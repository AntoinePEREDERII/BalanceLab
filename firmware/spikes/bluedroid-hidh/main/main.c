// SPDX-License-Identifier: MIT
// Spike prototype B (issue #11): ESP-IDF Bluedroid Classic HID host.
//
// Goal: show that Bluedroid's HID host API can carry raw board reports in
// both directions, with the Wii-style binary PIN, so the Link firmware can be
// a transparent bridge (spec §7.2). Written from the ESP-IDF API reference
// and the facts in spec §8.3; nothing is copied from other projects.
//
// What this does NOT prove: anything about a real board. Pairing, report
// rate and reconnection are J+21 checks (docs/adr/0002-link-firmware-stack.md).
#include <string.h>

#include "esp_bt.h"
#include "esp_bt_main.h"
#include "esp_gap_bt_api.h"
#include "esp_hidh_api.h"
#include "esp_mac.h"
#include "nvs_flash.h"
#include "spike_console.h"

static esp_bd_addr_t s_peer;
static bool s_has_peer;
static spike_pin_mode_t s_pin_mode = SPIKE_PIN_HOST_ADDR_REVERSED;

static void fmt_addr(const uint8_t *a, char out[18]) {
    snprintf(out, 18, "%02x:%02x:%02x:%02x:%02x:%02x", a[0], a[1], a[2], a[3], a[4], a[5]);
}

// ---------------------------------------------------------------- GAP

static void on_disc_res(const esp_bt_gap_cb_param_t *p) {
    uint32_t cod = 0;
    char name[ESP_BT_GAP_MAX_BDNAME_LEN + 1] = "";
    for (int i = 0; i < p->disc_res.num_prop; i++) {
        const esp_bt_gap_dev_prop_t *prop = &p->disc_res.prop[i];
        if (prop->type == ESP_BT_GAP_DEV_PROP_COD) {
            cod = *(uint32_t *)prop->val;
        } else if (prop->type == ESP_BT_GAP_DEV_PROP_BDNAME) {
            int n = prop->len < ESP_BT_GAP_MAX_BDNAME_LEN ? prop->len : ESP_BT_GAP_MAX_BDNAME_LEN;
            memcpy(name, prop->val, n);
            name[n] = '\0';
        }
    }
    spike_console_found(p->disc_res.bda, cod, name);
}

static void on_pin_req(const esp_bt_gap_cb_param_t *p) {
    // PRT-14 (verify): the PIN is 6 binary bytes, an address in reverse order.
    // SYNC-button pairing uses the host (ESP32) address; temporary pairing
    // (1+2 on a Wii Remote) uses the board's own address. Both stay selectable.
    uint8_t addr[6];
    if (s_pin_mode == SPIKE_PIN_HOST_ADDR_REVERSED) {
        ESP_ERROR_CHECK(esp_read_mac(addr, ESP_MAC_BT));
    } else {
        memcpy(addr, p->pin_req.bda, 6);
    }
    esp_bt_pin_code_t pin = {0};
    spike_pin_from_addr(addr, pin);
    esp_bt_gap_pin_reply((uint8_t *)p->pin_req.bda, true, 6, pin);
    spike_console_state("pin reply (%s address reversed)",
                        s_pin_mode == SPIKE_PIN_HOST_ADDR_REVERSED ? "host" : "board");
}

static void gap_cb(esp_bt_gap_cb_event_t event, esp_bt_gap_cb_param_t *p) {
    switch (event) {
    case ESP_BT_GAP_DISC_RES_EVT:
        on_disc_res(p);
        break;
    case ESP_BT_GAP_DISC_STATE_CHANGED_EVT:
        spike_console_state("scan %s", p->disc_st_chg.state == ESP_BT_GAP_DISCOVERY_STARTED ? "started" : "stopped");
        break;
    case ESP_BT_GAP_PIN_REQ_EVT:
        on_pin_req(p);
        break;
    case ESP_BT_GAP_AUTH_CMPL_EVT:
        spike_console_state("auth %s", p->auth_cmpl.stat == ESP_BT_STATUS_SUCCESS ? "ok" : "failed");
        break;
    default:
        break;
    }
}

// ---------------------------------------------------------------- HID host

static void hidh_cb(esp_hidh_cb_event_t event, esp_hidh_cb_param_t *p) {
    char a[18];
    switch (event) {
    case ESP_HIDH_INIT_EVT:
        spike_console_state("hid host init %d", p->init.status);
        break;
    case ESP_HIDH_OPEN_EVT:
        fmt_addr(p->open.bd_addr, a);
        if (p->open.status == ESP_HIDH_OK) {
            memcpy(s_peer, p->open.bd_addr, 6);
            s_has_peer = true;
            // is_orig = false means the board connected to us: the reconnection path.
            spike_console_state("connected %s %s", a, p->open.is_orig ? "outgoing" : "incoming");
        } else {
            spike_console_error("open failed %s status %d", a, p->open.status);
        }
        break;
    case ESP_HIDH_CLOSE_EVT:
        spike_console_state("disconnected reason %d", p->close.reason);
        s_has_peer = false;
        break;
    case ESP_HIDH_DATA_IND_EVT:
        // Raw interrupt-channel input report, forwarded as is with a timestamp.
        spike_console_input_report(p->data_ind.data, p->data_ind.len);
        break;
    case ESP_HIDH_DATA_EVT:
        if (p->send_data.status != ESP_HIDH_OK) {
            spike_console_error("send failed %d", p->send_data.status);
        }
        break;
    case ESP_HIDH_GET_DSCP_EVT:
        spike_console_state("descriptor vid %04x pid %04x len %u", p->dscp.vendor_id, p->dscp.product_id,
                            p->dscp.dl_len);
        break;
    default:
        break;
    }
}

// ---------------------------------------------------------------- console ops

static void op_scan(void) { esp_bt_gap_start_discovery(ESP_BT_INQ_MODE_GENERAL_INQUIRY, 8, 0); }

static void op_connect(const uint8_t addr[6]) {
    esp_bt_gap_cancel_discovery();
    esp_bt_hid_host_connect((uint8_t *)addr);
}

static void op_disconnect(void) {
    if (s_has_peer) {
        esp_bt_hid_host_disconnect(s_peer);
    }
}

static void op_send_output(const uint8_t *report, size_t len) {
    if (!s_has_peer) {
        spike_console_error("not connected");
        return;
    }
    // DATA | OUTPUT on the interrupt channel; the report ID is the first byte.
    esp_bt_hid_host_send_data(s_peer, (uint8_t *)report, len);
}

static void op_set_pin_mode(spike_pin_mode_t mode) {
    s_pin_mode = mode;
    spike_console_state("pin mode %s", mode == SPIKE_PIN_HOST_ADDR_REVERSED ? "host" : "board");
}

static const spike_console_ops_t s_ops = {
    .scan = op_scan,
    .connect = op_connect,
    .disconnect = op_disconnect,
    .send_output = op_send_output,
    .set_pin_mode = op_set_pin_mode,
};

void app_main(void) {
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
    bd_cfg.ssp_en = false; // the board uses legacy PIN pairing (PRT-14)
    ESP_ERROR_CHECK(esp_bluedroid_init_with_cfg(&bd_cfg));
    ESP_ERROR_CHECK(esp_bluedroid_enable());

    ESP_ERROR_CHECK(esp_bt_gap_register_callback(gap_cb));
    esp_bt_pin_code_t unused = {0};
    ESP_ERROR_CHECK(esp_bt_gap_set_pin(ESP_BT_PIN_TYPE_VARIABLE, 0, unused));
    ESP_ERROR_CHECK(esp_bt_gap_set_device_name("BalanceLab Link spike B"));
    // Connectable so a paired board can reconnect by itself (J+21 check).
    ESP_ERROR_CHECK(esp_bt_gap_set_scan_mode(ESP_BT_CONNECTABLE, ESP_BT_NON_DISCOVERABLE));

    ESP_ERROR_CHECK(esp_bt_hid_host_register_callback(hidh_cb));
    ESP_ERROR_CHECK(esp_bt_hid_host_init());

    spike_console_start(&s_ops);
}
