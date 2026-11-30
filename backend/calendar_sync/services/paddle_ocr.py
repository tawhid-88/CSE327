"""Small, lazy PaddleOCR adapter; uploaded image bytes are only written to a temp file."""
import json
import tempfile
import threading
from collections.abc import Mapping
from pathlib import Path


class PaddleOCRDependencyError(Exception):
    """PaddleOCR or its inference dependencies are unavailable."""


class PaddleOCRProcessingError(Exception):
    """PaddleOCR failed while processing an image."""


class PaddleOCRReader:
    def __init__(self, predictor=None):
        self._predictor = predictor
        self._model_lock = threading.Lock()
        self._inference_lock = threading.Lock()

    def _get_predictor(self):
        if self._predictor is None:
            with self._model_lock:
                if self._predictor is None:
                    try:
                        from paddleocr import PaddleOCR
                    except ImportError as exc:
                        raise PaddleOCRDependencyError from exc
                    self._predictor = PaddleOCR(
                        use_doc_orientation_classify=False,
                        use_doc_unwarping=False,
                        use_textline_orientation=False,
                        engine="paddle",
                        enable_mkldnn=False,
                    )
        return self._predictor

    @staticmethod
    def _texts(result) -> list[str]:
        payload = getattr(result, "json", result)
        if callable(payload):
            payload = payload()
        if isinstance(payload, str):
            payload = json.loads(payload)
        if not isinstance(payload, Mapping):
            raise ValueError("PaddleOCR returned an unsupported result.")
        payload = payload.get("res", payload)
        if not isinstance(payload, Mapping) or not isinstance(payload.get("rec_texts"), list):
            raise ValueError("PaddleOCR result did not contain recognized text.")
        return [text.strip() for text in payload["rec_texts"] if isinstance(text, str) and text.strip()]

    def read(self, image_bytes: bytes, mime_type: str) -> str:
        suffix = ".jpg" if mime_type == "image/jpeg" else ".png"
        try:
            with tempfile.TemporaryDirectory(prefix="calendar-ocr-") as directory:
                image_path = Path(directory) / f"announcement{suffix}"
                image_path.write_bytes(image_bytes)
                with self._inference_lock:
                    results = self._get_predictor().predict(input=str(image_path))
                    text_lines = [line for result in results for line in self._texts(result)]
            return "\n".join(text_lines)
        except PaddleOCRDependencyError:
            raise
        except Exception as exc:
            raise PaddleOCRProcessingError from exc


_reader = PaddleOCRReader()


def read_image_text(image_bytes: bytes, mime_type: str) -> str:
    return _reader.read(image_bytes, mime_type)
