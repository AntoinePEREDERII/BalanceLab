// SPDX-License-Identifier: MIT
#include "spike_console.h"

#include <stdarg.h>
#include <stdio.h>
#include <string.h>

#include "driver/uart.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

#define CONSOLE_UART UART_NUM_0
#define CONSOLE_LINE_MAX 160

static const spike_console_ops_t *s_ops;
static SemaphoreHandle_t s_out_lock;

static void lock(void) { xSemaphoreTake(s_out_lock, portMAX_DELAY); }
static void unlock(void) { xSemaphoreGive(s_out_lock); }

void spike_console_input_report(const uint8_t *report, size_t len) {
    int64_t t_us = esp_timer_get_time();
    lock();
    printf("I %lld", (long long)t_us);
    for (size_t i = 0; i < len; i++) {
        printf(" %02x", report[i]);
    }
    printf("\n");
    unlock();
}

void spike_console_found(const uint8_t a[6], uint32_t cod, const char *name) {
    lock();
    printf("F %02x:%02x:%02x:%02x:%02x:%02x %06lx %s\n", a[0], a[1], a[2], a[3], a[4], a[5],
           (unsigned long)cod, name ? name : "");
    unlock();
}

static void vline(char kind, const char *fmt, va_list ap) {
    lock();
    printf("%c ", kind);
    vprintf(fmt, ap);
    printf("\n");
    unlock();
}

void spike_console_state(const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    vline('L', fmt, ap);
    va_end(ap);
}

void spike_console_error(const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    vline('E', fmt, ap);
    va_end(ap);
}

static void handle_line(char *line) {
    uint8_t buf[32];
    switch (line[0]) {
    case 's':
        s_ops->scan();
        break;
    case 'c':
        if (spike_parse_addr(line + 1 + strspn(line + 1, " "), buf)) {
            s_ops->connect(buf);
        } else {
            spike_console_error("usage: c AA:BB:CC:DD:EE:FF");
        }
        break;
    case 'd':
        s_ops->disconnect();
        break;
    case 'o': {
        size_t n = spike_parse_hex(line + 1, buf, sizeof(buf));
        if (n > 0) {
            s_ops->send_output(buf, n);
        } else {
            spike_console_error("usage: o <hex bytes, report ID first>");
        }
        break;
    }
    case 'p':
        if (strstr(line, "board")) {
            s_ops->set_pin_mode(SPIKE_PIN_BOARD_ADDR_REVERSED);
        } else if (strstr(line, "host")) {
            s_ops->set_pin_mode(SPIKE_PIN_HOST_ADDR_REVERSED);
        } else {
            spike_console_error("usage: p host | p board");
        }
        break;
    case '\0':
        break;
    default:
        spike_console_error("unknown command: %s", line);
    }
}

static void reader_task(void *arg) {
    (void)arg;
    char line[CONSOLE_LINE_MAX];
    size_t len = 0;
    for (;;) {
        uint8_t c;
        if (uart_read_bytes(CONSOLE_UART, &c, 1, portMAX_DELAY) != 1) {
            continue;
        }
        if (c == '\r' || c == '\n') {
            line[len] = '\0';
            handle_line(line);
            len = 0;
        } else if (len < sizeof(line) - 1) {
            line[len++] = (char)c;
        }
    }
}

void spike_console_start(const spike_console_ops_t *ops) {
    s_ops = ops;
    s_out_lock = xSemaphoreCreateMutex();
    // stdout keeps going through the default console UART; we only add an RX driver.
    ESP_ERROR_CHECK(uart_driver_install(CONSOLE_UART, 256, 0, 0, NULL, 0));
    xTaskCreate(reader_task, "spike_console", 4096, NULL, 5, NULL);
    spike_console_state("ready");
}
