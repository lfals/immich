import numpy as np
from numpy.typing import NDArray

from immich_ml.models.base import InferenceModel
from immich_ml.models.transforms import decode_pil, letterbox, normalize, widen
from immich_ml.schemas import AnimalDetectionOptions, AnimalDetectionOutput, ModelSource, ModelTask, ModelType, Shape
from immich_ml.sessions.policy import ShapePolicy

from ._ops import ANIMAL_LABELS, DETECTION_SIZE, decode_yolo, nms


class AnimalDetector(InferenceModel[AnimalDetectionOptions]):
    depends = []
    identity = (ModelType.DETECTION, ModelTask.ANIMAL_RECOGNITION)
    sources = (ModelSource.YOLO,)
    shape_policy = ShapePolicy(dims=(Shape(batch=1, height=DETECTION_SIZE, width=DETECTION_SIZE),))

    def _predict(self, inputs: NDArray[np.uint8] | bytes, options: AnimalDetectionOptions) -> AnimalDetectionOutput:
        session = self.session.for_shape(self.shape_policy.dims[0])
        canvas, scale = letterbox(decode_pil(inputs), DETECTION_SIZE)
        blob: NDArray[np.float32] | NDArray[np.uint8] = (
            canvas[None]
            if session.normalizes_input
            else normalize(canvas.astype(np.float32), 0.0, 255.0).transpose(2, 0, 1)[None]
        )

        output = widen(session.run(None, {session.get_inputs()[0].name: blob})[0])
        boxes, scores, classes = decode_yolo(output, options.min_score)
        boxes /= scale
        keep = nms(boxes, scores)

        return {
            "boxes": boxes[keep].round(),
            "scores": scores[keep],
            "labels": [ANIMAL_LABELS[index] for index in classes[keep]],
        }
