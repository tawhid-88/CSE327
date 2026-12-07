from calendar_sync.services.extraction import ExtractionError


def test_invalid_image_file_is_a_400():
    assert ExtractionError("invalid_image_file", "x").http_status == 400


def test_too_many_events_is_still_422():
    assert ExtractionError("too_many_events", "x").http_status == 422
