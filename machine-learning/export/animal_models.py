"""
Exports the animal recognition models to the layout the service downloads from `immich-app/<name>`:

    <out>/YOLO11n/detection/model.onnx
    <out>/DINOv2-small/recognition/model.onnx

Needs torch, ultralytics, transformers and onnx, which the service itself does not:

    uv run --with torch --with ultralytics --with transformers --with onnx --with onnxslim \
        python export/animal_models.py --out ./animal-models
"""

import argparse
import shutil
from pathlib import Path

import onnxslim
import torch
from transformers import AutoModel
from ultralytics import YOLO

DETECTION_SIZE = 640
CROP_SIZE = 224
YOLO_WEIGHTS = {"YOLO11n": "yolo11n.pt", "YOLO11s": "yolo11s.pt", "YOLO11m": "yolo11m.pt"}
DINO_REPOSITORIES = {"DINOv2-small": "facebook/dinov2-small", "DINOv2-base": "facebook/dinov2-base"}


class PooledEmbedding(torch.nn.Module):
    def __init__(self, backbone: torch.nn.Module) -> None:
        super().__init__()
        self.backbone = backbone

    def forward(self, pixels: torch.Tensor) -> torch.Tensor:
        return self.backbone(pixel_values=pixels).pooler_output


def simplified(path: Path) -> Path:
    onnxslim.slim(str(path), output_model=str(path))
    return path


def export_detector(name: str, out: Path) -> Path:
    target = out / name / "detection" / "model.onnx"
    target.parent.mkdir(parents=True, exist_ok=True)
    exported = YOLO(YOLO_WEIGHTS[name]).export(format="onnx", imgsz=DETECTION_SIZE, dynamic=False, simplify=True)
    shutil.move(exported, target)
    return simplified(target)


def export_recognizer(name: str, out: Path) -> Path:
    target = out / name / "recognition" / "model.onnx"
    target.parent.mkdir(parents=True, exist_ok=True)
    model = PooledEmbedding(AutoModel.from_pretrained(DINO_REPOSITORIES[name])).eval()
    example = torch.zeros(1, 3, CROP_SIZE, CROP_SIZE)
    torch.onnx.export(
        model,
        (example,),
        str(target),
        input_names=["input"],
        output_names=["embedding"],
        dynamic_axes={"input": {0: "batch"}, "embedding": {0: "batch"}},
        opset_version=17,
        dynamo=False,
    )
    return simplified(target)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--detector", choices=sorted(YOLO_WEIGHTS), default="YOLO11n")
    parser.add_argument("--recognizer", choices=sorted(DINO_REPOSITORIES), default="DINOv2-small")
    args = parser.parse_args()
    print(export_detector(args.detector, args.out))
    print(export_recognizer(args.recognizer, args.out))


if __name__ == "__main__":
    main()
