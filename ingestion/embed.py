"""Encode the benchmark's public listing and fictional profile texts on CPU."""
import json
import sys

import torch
from huggingface_hub import hf_hub_download
from tokenizers import Tokenizer
from transformers import AutoModel

name = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
revision = "e8f8c211226b894fcb81acc59f3b34ba3efd5f42"
tokenizer = Tokenizer.from_file(hf_hub_download(name, "tokenizer.json", revision=revision))
tokenizer.enable_truncation(max_length=128)
tokenizer.enable_padding(pad_id=tokenizer.token_to_id("<pad>"), pad_token="<pad>")
model = AutoModel.from_pretrained(name, revision=revision, use_safetensors=True).eval()
texts = json.load(sys.stdin.buffer)
vectors = []
with torch.inference_mode():
    for start in range(0, len(texts), 32):
        batch = tokenizer.encode_batch(texts[start:start + 32])
        ids = torch.tensor([item.ids for item in batch])
        mask = torch.tensor([item.attention_mask for item in batch])
        hidden = model(input_ids=ids, attention_mask=mask).last_hidden_state
        # The checkpoint uses mean pooling over non-padding tokens.
        pooled = (hidden * mask.unsqueeze(-1)).sum(1) / mask.sum(1, keepdim=True)
        vectors.extend(torch.nn.functional.normalize(pooled, dim=1).tolist())
json.dump(vectors, sys.stdout, allow_nan=False)
