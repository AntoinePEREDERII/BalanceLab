# Bluetooth bridge logic of the Link: portable C, also built by test/host/run.sh.
idf_component_register(
    SRCS "link_bridge.c"
    INCLUDE_DIRS "include"
    REQUIRES link_protocol)
