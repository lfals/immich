from typing import Any

import numpy as np
from numpy.typing import NDArray
from PIL import Image

from immich_ml.config import settings
from immich_ml.models.base import InferenceModel
from immich_ml.models.transforms import decode_pil, normalize, serialize_np_array, widen
from immich_ml.schemas import (
    AnimalDetectionOutput,
    AnimalRecognitionOptions,
    AnimalRecognitionOutput,
    ModelSource,
    ModelTask,
    ModelType,
    Shape,
)
from immich_ml.sessions.policy import ShapePolicy, batches, runs

from ._ops import CROP_SIZE, IMAGENET_MEAN, IMAGENET_STD, crop_animal, l2_normalize


class AnimalRecognizer(InferenceModel[AnimalRecognitionOptions]):
    depends = [(ModelType.DETECTION, ModelTask.ANIMAL_RECOGNITION)]
    identity = (ModelType.RECOGNITION, ModelTask.ANIMAL_RECOGNITION)
    sources = (ModelSource.DINOV2,)

    def __init__(self, model_name: str, **model_kwargs: Any) -> None:
        super().__init__(model_name, **model_kwargs)
        sizes = batches(settings.max_batch_size.animal_recognition)
        self.shape_policy = ShapePolicy(dims=tuple(Shape(batch) for batch in sizes))

    def _predict(
        self,
        inputs: NDArray[np.uint8] | bytes | Image.Image,
        animals: AnimalDetectionOutput,
        options: AnimalRecognitionOptions,
    ) -> AnimalRecognitionOutput:
        boxes = animals["boxes"]
        if boxes.shape[0] == 0:
            return []
        image = np.asarray(decode_pil(inputs), dtype=np.uint8)
        sizes = runs(len(boxes), self.session.batches)
        crops: NDArray[np.float32] | NDArray[np.uint8] = np.empty((len(boxes), CROP_SIZE, CROP_SIZE, 3), dtype=np.uint8)
        for crop, box in zip(crops, boxes):
            crop_animal(image, box, crop)
        if not self.session.for_shape(Shape(sizes[0])).normalizes_input:
            crops = normalize(crops.astype(np.float32, order="C") / 255.0, IMAGENET_MEAN, IMAGENET_STD).transpose(
                0, 3, 1, 2
            )
            crops = np.ascontiguousarray(crops)
        embeddings = l2_normalize(self._predict_batch(crops, sizes))
        return self.postprocess(animals, embeddings)

    def _predict_batch(self, crops: NDArray[np.float32] | NDArray[np.uint8], sizes: list[int]) -> NDArray[np.float32]:
        embeddings = []
        start = 0
        for size in sizes:
            session = self.session.for_shape(Shape(size))
            output = session.run(None, {session.get_inputs()[0].name: crops[start : start + size]})[0]
            embeddings.append(widen(output))
            start += size
        return embeddings[0] if len(embeddings) == 1 else np.concatenate(embeddings, axis=0)

    def postprocess(self, animals: AnimalDetectionOutput, embeddings: NDArray[np.float32]) -> AnimalRecognitionOutput:
        return [
            {
                "boundingBox": {"x1": x1, "y1": y1, "x2": x2, "y2": y2},
                "embedding": serialize_np_array(embedding),
                "score": score,
                "label": label,
            }
            for (x1, y1, x2, y2), embedding, score, label in zip(
                animals["boxes"], embeddings, animals["scores"], animals["labels"]
            )
        ]
