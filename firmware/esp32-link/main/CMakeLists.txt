idf_component_register(
    SRCS "main.c"
    PRIV_REQUIRES link_protocol esp_driver_uart esp_driver_gpio esp_hw_support)
