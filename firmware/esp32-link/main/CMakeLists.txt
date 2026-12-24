idf_component_register(
    SRCS "main.c" "bt_bluedroid.c"
    PRIV_REQUIRES link_protocol link_bridge bt nvs_flash esp_timer esp_driver_uart
                  esp_driver_gpio esp_hw_support)
