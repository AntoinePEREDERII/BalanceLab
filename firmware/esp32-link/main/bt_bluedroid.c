// SPDX-License-Identifier: MIT
/*
 * Bluedroid glue: maps ESP-IDF's Classic GAP and HID host API onto the bridge logic
 * (components/link_bridge). Written from the ESP-IDF API reference (esp_gap_bt_api.h,
 * esp_hidh_api.h); the behaviour lives in link_bridge.c, which is host-tested.
 *
 * Not yet run against a real board: pairing, report rate and reconnection are J+21 steps
 * (docs/hardware/test-plan-j21.md, steps LNK-11 to LNK-15).
 */
#include "bt_bluedroid.h"

#include <string.h>

#include "esp_bt.h"
#include "esp_bt_main.h"
#include "esp_gap_bt_api.h"
#include "esp_hidh_api.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "nvs_flash.h"

static link_bridge_t *s_bridge;
static SemaphoreHandle_t s_lock;

/* ---- ops called by the bridge ------------------------------------------------------ */

static void op_lock(void *ctx)
{
    (void)ctx;
    xSemaphoreTake(s_lock, portMAX_DELAY);
}

static void op_unlock(void *ctx)
{
    (void)ctx;
    xSemaphoreGive(s_lock);
}

static int op_start_discovery(void *ctx, uint8_t duration_s)
{
    (void)ctx;
    /* Inquiry length is in units of 1.28 s, 0x01 to 0x30. */
    unsigned units = ((unsigned)duration_s * 100u + 127u) / 128u;
    if (units < 1) units = 1;
    if (units > 0x30) units = 0x30;
    return esp_bt_gap_start_discovery(ESP_BT_INQ_MODE_GENERAL_INQUIRY, (uint8_t)units, 0) ==
                   ESP_OK
               ? 0
               : -1;
}

static int op_cancel_discovery(void *ctx)
{
    (void)ctx;
    esp_bt_gap_cancel_discovery();
    return 0;
}

static int op_hid_connect(void *ctx, const uint8_t address[LINK_ADDR_LEN])
{
    (void)ctx;
    esp_bd_addr_t a;
    memcpy(a, address, sizeof a);
    return esp_bt_hid_host_connect(a) == ESP_OK ? 0 : -1;
}

static int op_hid_disconnect(void *ctx, const uint8_t address[LINK_ADDR_LEN])
{
    (void)ctx;
    esp_bd_addr_t a;
    memcpy(a, address, sizeof a);
    return esp_bt_hid_host_disconnect(a) == ESP_OK ? 0 : -1;
}

static int op_hid_send(void *ctx, const uint8_t address[LINK_ADDR_LEN], const uint8_t *report,
                       size_t len)
{
    (void)ctx;
    esp_bd_addr_t a;
    memcpy(a, address, sizeof a);
    /* DATA | OUTPUT on the interrupt channel; the stack adds the 0xA2 header (PRT-21). */
    static uint8_t buf[LINK_MAX_BODY_LENGTH];
    if (len > sizeof buf) return -1;
    memcpy(buf, report, len);
    return esp_bt_hid_host_send_data(a, buf, len) == ESP_OK ? 0 : -1;
}

static void op_pin_reply(void *ctx, const uint8_t address[LINK_ADDR_LEN], bool accept,
                         const uint8_t pin[6])
{
    (void)ctx;
    esp_bd_addr_t a;
    memcpy(a, address, sizeof a);
    esp_bt_pin_code_t code = {0};
    if (accept && pin) memcpy(code, pin, 6);
    esp_bt_gap_pin_reply(a, accept, accept ? 6 : 0, code);
}

/* ---- Bluedroid callbacks ----------------------------------------------------------- */

static void on_disc_res(esp_bt_gap_cb_param_t *p)
{
    const char *name = NULL;
    size_t name_len = 0;
    for (int i = 0; i < p->disc_res.num_prop; i++) {
        esp_bt_gap_dev_prop_t *prop = &p->disc_res.prop[i];
        if (prop->type == ESP_BT_GAP_DEV_PROP_BDNAME && prop->len > 0) {
            name = (const char *)prop->val;
            name_len = strnlen(name, (size_t)prop->len);
        } else if (prop->type == ESP_BT_GAP_DEV_PROP_EIR && name == NULL) {
            uint8_t len = 0;
            uint8_t *n = esp_bt_gap_resolve_eir_data((uint8_t *)prop->val,
                                                     ESP_BT_EIR_TYPE_CMPL_LOCAL_NAME, &len);
            if (n == NULL)
                n = esp_bt_gap_resolve_eir_data((uint8_t *)prop->val,
                                                ESP_BT_EIR_TYPE_SHORT_LOCAL_NAME, &len);
            if (n) {
                name = (const char *)n;
                name_len = len;
            }
        }
    }
    link_bridge_on_found(s_bridge, p->disc_res.bda, name, name_len);
}

static void gap_cb(esp_bt_gap_cb_event_t event, esp_bt_gap_cb_param_t *p)
{
    switch (event) {
    case ESP_BT_GAP_DISC_RES_EVT:
        on_disc_res(p);
        break;
    case ESP_BT_GAP_DISC_STATE_CHANGED_EVT:
        if (p->disc_st_chg.state == ESP_BT_GAP_DISCOVERY_STOPPED)
            link_bridge_on_discovery_stopped(s_bridge);
        break;
    case ESP_BT_GAP_PIN_REQ_EVT:
        link_bridge_on_pin_request(s_bridge, p->pin_req.bda);
        break;
    case ESP_BT_GAP_AUTH_CMPL_EVT:
        link_bridge_on_auth_complete(s_bridge, p->auth_cmpl.bda,
                                     p->auth_cmpl.stat == ESP_BT_STATUS_SUCCESS
                                         ? 0
                                         : (uint8_t)p->auth_cmpl.stat);
        break;
    default:
        break;
    }
}

static void hidh_cb(esp_hidh_cb_event_t event, esp_hidh_cb_param_t *p)
{
    switch (event) {
    case ESP_HIDH_OPEN_EVT:
        if (p->open.conn_status == ESP_HIDH_CONN_STATE_CONNECTING) break; /* not final yet */
        link_bridge_on_open(s_bridge, p->open.bd_addr,
                            p->open.status == ESP_HIDH_OK ? 0 : (uint8_t)p->open.status,
                            !p->open.is_orig);
        break;
    case ESP_HIDH_CLOSE_EVT: {
        /* The close event carries no address: it is the bridge's peer. */
        uint8_t peer[LINK_ADDR_LEN];
        op_lock(NULL);
        memcpy(peer, s_bridge->peer, sizeof peer);
        op_unlock(NULL);
        link_bridge_on_close(s_bridge, peer, p->close.reason);
        break;
    }
    case ESP_HIDH_DATA_IND_EVT:
        /* Timestamp first, as close to the stack's hand-over as possible (spec §7.2). */
        link_bridge_on_input_report(s_bridge, (uint64_t)esp_timer_get_time(), p->data_ind.data,
                                    p->data_ind.len);
        break;
    default:
        break;
    }
}

void bt_bluedroid_ops(link_bt_ops_t *ops)
{
    if (s_lock == NULL) s_lock = xSemaphoreCreateMutex();
    *ops = (link_bt_ops_t){
        .ctx = NULL,
        .lock = op_lock,
        .unlock = op_unlock,
        .start_discovery = op_start_discovery,
        .cancel_discovery = op_cancel_discovery,
        .hid_connect = op_hid_connect,
        .hid_disconnect = op_hid_disconnect,
        .hid_send = op_hid_send,
        .pin_reply = op_pin_reply,
    };
}

void bt_bluedroid_start(link_bridge_t *bridge)
{
    s_bridge = bridge;

    /* Bonds live in NVS, so a paired board can reconnect after a reset. */
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);

    ESP_ERROR_CHECK(esp_bt_controller_mem_release(ESP_BT_MODE_BLE));
    esp_bt_controller_config_t bt_cfg = BT_CONTROLLER_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_bt_controller_init(&bt_cfg));
    ESP_ERROR_CHECK(esp_bt_controller_enable(ESP_BT_MODE_CLASSIC_BT));

    esp_bluedroid_config_t bd_cfg = BT_BLUEDROID_INIT_CONFIG_DEFAULT();
    bd_cfg.ssp_en = false; /* the board uses legacy PIN pairing (PRT-14) */
    ESP_ERROR_CHECK(esp_bluedroid_init_with_cfg(&bd_cfg));
    ESP_ERROR_CHECK(esp_bluedroid_enable());

    ESP_ERROR_CHECK(esp_bt_gap_register_callback(gap_cb));
    esp_bt_pin_code_t unused = {0};
    ESP_ERROR_CHECK(esp_bt_gap_set_pin(ESP_BT_PIN_TYPE_VARIABLE, 0, unused));
    ESP_ERROR_CHECK(esp_bt_gap_set_device_name("BalanceLab Link"));
    /* Connectable, so a bonded board can reconnect by itself; not discoverable. */
    ESP_ERROR_CHECK(esp_bt_gap_set_scan_mode(ESP_BT_CONNECTABLE, ESP_BT_NON_DISCOVERABLE));

    ESP_ERROR_CHECK(esp_bt_hid_host_register_callback(hidh_cb));
    ESP_ERROR_CHECK(esp_bt_hid_host_init());
}
