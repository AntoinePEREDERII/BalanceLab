# BalanceLab Link firmware (issue #13): transparent Bluetooth Classic to USB serial bridge.
# Original ESP32 only: the board needs Bluetooth Classic (spec §7.2, ADR-002).
cmake_minimum_required(VERSION 3.16)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(balancelab_link)
