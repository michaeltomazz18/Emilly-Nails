#!/usr/bin/env bash
# Copia os arquivos comuns (estilo, utilidades, configuração e ícones)
# de compartilhado/ para cliente/assets e admin/assets.
# Rode sempre que editar algo em compartilhado/:  bash scripts/sincronizar.sh
set -e
cd "$(dirname "$0")/.."
for destino in cliente/assets admin/assets; do
  cp compartilhado/* "$destino"/
done
echo "Arquivos compartilhados copiados para cliente/ e admin/."
