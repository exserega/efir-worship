"""Локальные адаптеры для стенда. Не загружают модели из сети."""

from pathlib import Path

import numpy as np
from tokenizers import Tokenizer


class Encoder:
    def __init__(self, folder: Path):
        self.tokens = Tokenizer.from_file(str(folder / "tokenizer.json"))
        self.tokens.enable_truncation(max_length=512)
        self.tokens.enable_padding(pad_id=self.tokens.padding["pad_id"] if self.tokens.padding else 0)

    def encode(self, texts, *, query=False):
        prefix = self.query if query else self.passage
        items = self.tokens.encode_batch([prefix + text for text in texts])
        ids = np.asarray([row.ids for row in items], dtype=np.int64)
        mask = np.asarray([row.attention_mask for row in items], dtype=np.int64)
        hidden = self.forward(ids, mask)
        # Усредняем только непустые позиции, затем нормируем длину вектора.
        vectors = (hidden * mask[..., None].astype(np.float32)).sum(axis=1)
        norm = np.linalg.norm(vectors, axis=1, keepdims=True)
        if not np.isfinite(norm).all() or (norm == 0).any():
            raise ValueError("Модель вернула некорректный вектор")
        return vectors / norm


class UserEncoder(Encoder):
    query = "search_query: "
    passage = "search_document: "

    def __init__(self, folder, threads):
        super().__init__(folder)
        import torch
        from transformers import AutoModel

        torch.set_num_threads(threads)
        self.torch = torch
        self.model = AutoModel.from_pretrained(
            folder, local_files_only=True, trust_remote_code=False, use_safetensors=True,
            reference_compile=False, attn_implementation="sdpa",
        ).eval()

    def forward(self, ids, mask):
        with self.torch.inference_mode():
            return self.model(input_ids=self.torch.from_numpy(ids),
                              attention_mask=self.torch.from_numpy(mask)).last_hidden_state.numpy()


class E5Encoder(Encoder):
    query = "query: "
    passage = "passage: "

    def __init__(self, folder, threads):
        super().__init__(folder)
        import onnxruntime as ort

        config = ort.SessionOptions()
        config.intra_op_num_threads = threads
        self.session = ort.InferenceSession(str(folder / "onnx/model_qint8_avx512_vnni.onnx"),
                                            config, providers=["CPUExecutionProvider"])
        self.names = [item.name for item in self.session.get_inputs()]

    def forward(self, ids, mask):
        inputs = {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)}
        return self.session.run(None, {name: inputs[name] for name in self.names})[0]


MODELS = {"USER2-small": UserEncoder, "multilingual-e5-small": E5Encoder}
