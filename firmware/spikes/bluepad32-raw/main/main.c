// SPDX-License-Identifier: MIT
// Spike prototype A (issue #11): Bluepad32 with a raw report tap.
//
// Bluepad32's public platform API delivers parsed and calibrated controller
// data, not raw reports. This prototype checks whether raw passthrough is
// still reachable: once a board is ready, it wraps the device's input-report
// parser so every raw report is forwarded before Bluepad32 parses it, and it
// sends host output reports on the interrupt channel.
//
// Written against Bluepad32's public headers (Apache-2.0). It links BTstack,
// whose license forbids commercial use: see docs/adr/0002-link-firmware-stack.md.
// Nothing here proves behaviour on a real board; that is the J+21 test plan.
#include <btstack_port_esp32.h>
#include <btstack_run_loop.h>
#include <string.h>
#include <uni.h>

#include "sdkconfig.h"
#include "spike_console.h"

#ifndef CONFIG_BLUEPAD32_PLATFORM_CUSTOM
#error "Needs CONFIG_BLUEPAD32_PLATFORM_CUSTOM"
#endif

#define OUT_MAX 32

static uni_hid_device_t *s_dev;
static report_parse_input_report_fn_t s_original_parse;

// ------------------------------------------------------------- raw tap

static void tap_parse_input_report(uni_hid_device_t *d, const uint8_t *report, uint16_t len) {
    // `report` starts at the report ID (the 0xA1 DATA|INPUT header is stripped).
    spike_console_input_report(report, len);
    if (s_original_parse) {
        s_original_parse(d, report, len);
    }
}

// ------------------------------------------------------------- platform

static void p_init(int argc, const char **argv) {
    (void)argc;
    (void)argv;
}

static void p_on_init_complete(void) {
    uni_bt_start_scanning_and_autoconnect_unsafe();
    spike_console_state("bluepad32 ready, scanning");
}

static uni_error_t p_on_device_discovered(bd_addr_t addr, const char *name, uint16_t cod, uint8_t rssi) {
    (void)rssi;
    spike_console_found(addr, cod, name);
    return UNI_ERROR_SUCCESS;
}

static void p_on_device_connected(uni_hid_device_t *d) {
    spike_console_state("connected %s", bd_addr_to_str(d->conn.btaddr));
}

static void p_on_device_disconnected(uni_hid_device_t *d) {
    if (d == s_dev) {
        s_dev = NULL;
        s_original_parse = NULL;
    }
    spike_console_state("disconnected");
}

static uni_error_t p_on_device_ready(uni_hid_device_t *d) {
    s_dev = d;
    s_original_parse = d->report_parser.parse_input_report;
    d->report_parser.parse_input_report = tap_parse_input_report;
    spike_console_state("ready, raw tap installed (%s)", s_original_parse ? "chained" : "no parser");
    return UNI_ERROR_SUCCESS;
}

static void p_on_controller_data(uni_hid_device_t *d, uni_controller_t *ctl) {
    (void)d;
    (void)ctl; // parsed data is ignored: the host gets raw reports only
}

static const uni_property_t *p_get_property(uni_property_idx_t idx) {
    (void)idx;
    return NULL;
}

static void p_on_oob_event(uni_platform_oob_event_t event, void *data) {
    (void)event;
    (void)data;
}

static struct uni_platform s_platform = {
    .name = "BalanceLab Link spike A",
    .init = p_init,
    .on_init_complete = p_on_init_complete,
    .on_device_discovered = p_on_device_discovered,
    .on_device_connected = p_on_device_connected,
    .on_device_disconnected = p_on_device_disconnected,
    .on_device_ready = p_on_device_ready,
    .on_controller_data = p_on_controller_data,
    .get_property = p_get_property,
    .on_oob_event = p_on_oob_event,
};

// ------------------------------------------------------------- console ops
// The console runs on its own task; BTstack is single-threaded, so every
// call is scheduled onto the BTstack run loop.

static btstack_context_callback_registration_t s_cb_out;
static btstack_context_callback_registration_t s_cb_misc;
static uint8_t s_out[OUT_MAX + 1];
static uint16_t s_out_len;
// Set by the console task, cleared on the BTstack thread once the report is
// sent: one output report in flight at a time, so s_out and s_cb_out are never
// changed while the run loop still holds them.
static volatile bool s_out_busy;

static void do_send_output(void *ctx) {
    (void)ctx;
    if (!s_dev) {
        spike_console_error("not connected");
    } else {
        uni_hid_device_send_intr_report(s_dev, s_out, s_out_len);
    }
    s_out_busy = false;
}

static void do_scan(void *ctx) {
    (void)ctx;
    uni_bt_start_scanning_and_autoconnect_unsafe();
    spike_console_state("scanning (bluepad32 connects by itself)");
}

static void do_disconnect(void *ctx) {
    (void)ctx;
    if (s_dev) {
        uni_hid_device_disconnect(s_dev);
    }
}

static void schedule(btstack_context_callback_registration_t *reg, void (*fn)(void *)) {
    reg->callback = fn;
    reg->context = NULL;
    btstack_run_loop_execute_on_main_thread(reg);
}

static void op_scan(void) { schedule(&s_cb_misc, do_scan); }

static void op_connect(const uint8_t addr[6]) {
    (void)addr;
    spike_console_error("bluepad32 picks devices itself during a scan; use 's'");
}

static void op_disconnect(void) { schedule(&s_cb_misc, do_disconnect); }

static void op_send_output(const uint8_t *report, size_t len) {
    if (len > OUT_MAX) {
        spike_console_error("report too long");
        return;
    }
    if (s_out_busy) {
        spike_console_error("previous output report still pending, try again");
        return;
    }
    s_out_busy = true;
    s_out[0] = 0xA2; // DATA | OUTPUT header expected by Bluepad32's sender
    memcpy(&s_out[1], report, len);
    s_out_len = (uint16_t)(len + 1);
    schedule(&s_cb_out, do_send_output);
}

static void op_set_pin_mode(spike_pin_mode_t mode) {
    (void)mode;
    // Bluepad32 4.2.0 always answers with the host address reversed (SYNC pairing).
    spike_console_error("pin mode is fixed by bluepad32 (host address reversed)");
}

static const spike_console_ops_t s_ops = {
    .scan = op_scan,
    .connect = op_connect,
    .disconnect = op_disconnect,
    .send_output = op_send_output,
    .set_pin_mode = op_set_pin_mode,
};

int app_main(void) {
    btstack_init();
    uni_platform_set_custom(&s_platform);
    uni_init(0, NULL);
    spike_console_start(&s_ops);
    btstack_run_loop_execute(); // does not return
    return 0;
}
