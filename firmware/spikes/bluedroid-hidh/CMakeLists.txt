# Spike prototype B (issue #11): ESP-IDF Bluedroid Classic HID host, raw passthrough.
cmake_minimum_required(VERSION 3.16)
set(EXTRA_COMPONENT_DIRS "${CMAKE_CURRENT_LIST_DIR}/../common")
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(bl_spike_bluedroid_hidh)
