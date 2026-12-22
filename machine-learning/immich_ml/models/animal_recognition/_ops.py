import cv2
import numpy as np
from numpy.typing import NDArray

from immich_ml.models.transforms import ensure_dims

DETECTION_SIZE = 640
CROP_SIZE = 224
NMS_THRESHOLD = 0.45
BOX_CHANNELS = 4

ANIMAL_CLASSES = {
    14: "bird",
    15: "cat",
    16: "dog",
    17: "horse",
    18: "sheep",
    19: "cow",
    20: "elephant",
    21: "bear",
    22: "zebra",
    23: "giraffe",
}
ANIMAL_IDS = np.array(list(ANIMAL_CLASSES), dtype=np.intp)
ANIMAL_LABELS = tuple(ANIMAL_CLASSES.values())

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def decode_yolo(
    output: NDArray[np.float32], min_score: float
) -> tuple[NDArray[np.float32], NDArray[np.float32], NDArray[np.intp]]:
    predictions = ensure_dims(output, 3)[0]
    if predictions.shape[0] < predictions.shape[1]:
        predictions = predictions.T

    class_scores = predictions[:, BOX_CHANNELS:][:, ANIMAL_IDS]
    best = class_scores.argmax(axis=1)
    scores = class_scores[np.arange(len(best)), best]
    candidates = scores >= min_score

    centers = predictions[candidates, :2]
    half_sizes = predictions[candidates, 2:BOX_CHANNELS] / 2
    boxes = np.concatenate([centers - half_sizes, centers + half_sizes], axis=1)
    return boxes.astype(np.float32, copy=False), scores[candidates], best[candidates]


def nms(boxes: NDArray[np.float32], scores: NDArray[np.float32]) -> NDArray[np.intp]:
    if len(boxes) == 0:
        return np.empty(0, dtype=np.intp)
    xywh = np.column_stack([boxes[:, 0], boxes[:, 1], boxes[:, 2] - boxes[:, 0], boxes[:, 3] - boxes[:, 1]])
    keep = cv2.dnn.NMSBoxes(xywh.tolist(), scores.tolist(), 0.0, NMS_THRESHOLD)
    return np.asarray(keep, dtype=np.intp).reshape(-1)


def crop_animal(image: NDArray[np.uint8], box: NDArray[np.float32], crop: NDArray[np.uint8]) -> None:
    height, width = image.shape[:2]
    x1, y1 = max(int(box[0]), 0), max(int(box[1]), 0)
    x2, y2 = min(int(np.ceil(box[2])), width), min(int(np.ceil(box[3])), height)
    if x2 <= x1 or y2 <= y1:
        x1, y1, x2, y2 = 0, 0, width, height
    cv2.resize(image[y1:y2, x1:x2], (CROP_SIZE, CROP_SIZE), dst=crop, interpolation=cv2.INTER_CUBIC)


def l2_normalize(embeddings: NDArray[np.float32]) -> NDArray[np.float32]:
    norms = np.linalg.norm(embeddings, axis=1, keepdims=True)
    return (embeddings / np.maximum(norms, np.float32(1e-12))).astype(np.float32, copy=False)
