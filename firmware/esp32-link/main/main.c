/*
 * BalanceLab Link firmware, v0 step 1: the serial session over UART0.
 *
 * The Link speaks protocol v1 (docs/link/serial-protocol.md) at 921600 baud. This step
 * answers HELLO and checks frames; the Bluetooth bridge (ADR-002, Bluedroid HID host)
 * comes next, so the Bluetooth commands answer ERROR bluetooth for now.
 */
#include <stdio.h>
#include <string.h>

#include "driver/gpio.h"
#include "driver/uart.h"
#include "esp_mac.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "link_session.h"
#include "link_version.h"
#include "sdkconfig.h"

#define LINK_UART UART_NUM_0
#define LINK_UART_TX_GPIO 1 /* UART0 pins of the original ESP32, wired to the USB-serial chip */
#define LINK_UART_RX_GPIO 3
#define LINK_BAUD 921600
#define LINK_UART_BUF 4096

static link_session_t s_session;

/* uart_write_bytes holds the driver's TX lock for a whole call, so frames written from
 * different tasks never interleave. */
static void uart_write(void *ctx, const uint8_t *frame, size_t len)
{
    (void)ctx;
    uart_write_bytes(LINK_UART, frame, len);
}

static int no_bluetooth_scan(void *ctx, uint8_t duration_s)
{
    (void)ctx;
    (void)duration_s;
    return LINK_ERR_BLUETOOTH;
}

static int no_bluetooth_connect(void *ctx, const uint8_t address[LINK_ADDR_LEN],
                                link_pairing_t pairing)
{
    (void)ctx;
    (void)address;
    (void)pairing;
    return LINK_ERR_BLUETOOTH;
}

static int no_bluetooth_disconnect(void *ctx, const uint8_t address[LINK_ADDR_LEN])
{
    (void)ctx;
    (void)address;
    return LINK_ERR_BLUETOOTH;
}

static int no_board_report(void *ctx, const uint8_t *report, size_t len)
{
    (void)ctx;
    (void)report;
    (void)len;
    return LINK_ERR_NOT_CONNECTED;
}

static void led_init(void)
{
#if CONFIG_LINK_STATUS_LED_GPIO >= 0
    gpio_reset_pin(CONFIG_LINK_STATUS_LED_GPIO);
    gpio_set_direction(CONFIG_LINK_STATUS_LED_GPIO, GPIO_MODE_OUTPUT);
#endif
}

static void led_set(bool on)
{
#if CONFIG_LINK_STATUS_LED_GPIO >= 0
#if CONFIG_LINK_STATUS_LED_ACTIVE_LOW
    on = !on;
#endif
    gpio_set_level(CONFIG_LINK_STATUS_LED_GPIO, on ? 1 : 0);
#else
    (void)on;
#endif
}

static void uart_init(void)
{
    const uart_config_t cfg = {
        .baud_rate = LINK_BAUD,
        .data_bits = UART_DATA_8_BITS,
        .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1,
        .flow_ctrl = UART_HW_FLOWCTRL_DISABLE,
        .source_clk = UART_SCLK_DEFAULT,
    };
    ESP_ERROR_CHECK(uart_driver_install(LINK_UART, LINK_UART_BUF, LINK_UART_BUF, 0, NULL, 0));
    ESP_ERROR_CHECK(uart_param_config(LINK_UART, &cfg));
    ESP_ERROR_CHECK(uart_set_pin(LINK_UART, LINK_UART_TX_GPIO, LINK_UART_RX_GPIO,
                                 UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE));
}

void app_main(void)
{
    led_init();
    led_set(false);
    uart_init();

    link_session_info_t info = {
        .fw_major = LINK_FW_MAJOR,
        .fw_minor = LINK_FW_MINOR,
        .fw_patch = LINK_FW_PATCH,
        .capabilities = LINK_CAP_RAW_REPORTS | LINK_CAP_BOTH_PIN_RULES,
    };
    /* The Bluetooth address, in display order (docs/link/serial-protocol.md §3). */
    ESP_ERROR_CHECK(esp_read_mac(info.link_address, ESP_MAC_BT));
    const link_session_ops_t ops = {
        .ctx = NULL,
        .write = uart_write,
        .scan_start = no_bluetooth_scan,
        .connect = no_bluetooth_connect,
        .disconnect = no_bluetooth_disconnect,
        .report_out = no_board_report,
    };
    link_session_init(&s_session, &ops, &info);

    /* End any boot noise as one frame, so the first real frame starts clean. */
    const uint8_t zero = 0x00;
    uart_write_bytes(LINK_UART, &zero, 1);
    char line[64];
    snprintf(line, sizeof line, "BalanceLab Link firmware %d.%d.%d ready", LINK_FW_MAJOR,
             LINK_FW_MINOR, LINK_FW_PATCH);
    link_session_log(&s_session, LINK_LOG_INFO, line);

    static uint8_t buf[256];
    for (;;) {
        int n = uart_read_bytes(LINK_UART, buf, sizeof buf, pdMS_TO_TICKS(20));
        if (n > 0) link_session_feed(&s_session, buf, (size_t)n);
        led_set(s_session.hello_ok);
    }
}
