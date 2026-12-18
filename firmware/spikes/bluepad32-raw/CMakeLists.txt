# Spike prototype A (issue #11): Bluepad32 (BTstack) with a raw report tap.
# Bluepad32 is fetched outside the tree by tools/firmware/fetch-bluepad32.sh.
cmake_minimum_required(VERSION 3.16)
set(CMAKE_C_STANDARD 11)

if(NOT DEFINED ENV{BLUEPAD32_ROOT})
  message(FATAL_ERROR "Set BLUEPAD32_ROOT: export BLUEPAD32_ROOT=\"$(tools/firmware/fetch-bluepad32.sh)\"")
endif()
set(BLUEPAD32_ROOT $ENV{BLUEPAD32_ROOT})
set(BTSTACK_ROOT ${BLUEPAD32_ROOT}/external/btstack)
set(EXTRA_COMPONENT_DIRS ${BLUEPAD32_ROOT}/src/components "${CMAKE_CURRENT_LIST_DIR}/../common")

include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(bl_spike_bluepad32_raw)
