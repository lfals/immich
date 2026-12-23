# Immich com reconhecimento de animais

Esta variante do Immich detecta cães, gatos, aves e outros animais nas fotos e agrupa as fotos do mesmo animal. Os animais aparecem no menu **Animais** da web.

## Subir no servidor

```bash
git clone https://github.com/lfals/immich.git && cd immich
docker/build-animals.sh                 # constrói as imagens (a primeira vez demora)
cd docker
cp animals.env.example .env             # ajuste senhas e pastas
docker compose -f docker-compose.animals.yml up -d
```

Abra `http://IP-DO-SERVIDOR:2283`, crie o usuário administrador e envie ou importe as fotos.

## Fotos que já existem no servidor

Defina `EXTERNAL_LIBRARY_LOCATION` no `.env` com a pasta das fotos. Ela é montada somente leitura em `/external-library`. Depois, em **Administração > Bibliotecas**, crie uma biblioteca externa com a pasta em `/external-library/...` e escaneie.

## Rodar o reconhecimento

- Fotos novas são analisadas automaticamente.
- Para as fotos que já existem, vá em **Administração > Jobs > Reconhecimento de animais** e clique em **Missing** (só as pendentes) ou **All**.
- Ajustes em **Administração > Configurações > Aprendizado de máquina > Reconhecimento de animais**: score mínimo de detecção e a distância máxima para considerar dois registros o mesmo animal (padrão 0,4; menor separa mais, maior junta mais).

## Como funciona

O serviço de ML usa YOLO11n para achar os animais e DINOv2-small para gerar uma assinatura de cada um. Os modelos são exportados para ONNX durante o build da imagem de ML (`machine-learning/Dockerfile.animals`), não é preciso baixar nada depois.
