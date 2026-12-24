# Link serial protocol v1 codec: portable C, also built by test/host/run.sh.
idf_component_register(
    SRCS "link_crc16.c" "link_cobs.c" "link_utf8.c" "link_codec.c" "link_reader.c"
         "link_session.c"
    INCLUDE_DIRS "include")
