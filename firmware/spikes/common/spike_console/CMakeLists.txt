idf_component_register(SRCS "spike_console.c" "spike_util.c"
                       INCLUDE_DIRS "include"
                       REQUIRES esp_driver_uart esp_timer)
