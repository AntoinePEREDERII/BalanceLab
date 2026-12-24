// SPDX-License-Identifier: MIT
/* Bluedroid (ESP-IDF) glue for the Link's Bluetooth bridge (ADR-002). */
#pragma once
#include "link_bridge.h"

/* The Bluedroid calls the bridge needs. Call before link_bridge_init. */
void bt_bluedroid_ops(link_bt_ops_t *ops);

/* Starts the controller and Bluedroid (Classic only, legacy PIN pairing) and registers the
 * GAP and HID host callbacks, which drive the bridge. The bridge must be initialised. */
void bt_bluedroid_start(link_bridge_t *bridge);
