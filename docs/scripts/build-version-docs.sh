#!/bin/bash
VERSION=$1
SHA=$(git rev-parse HEAD)

if [ -z "$VERSION" ]; then
  echo "Usage: yarn docs:version <version>"
  exit 1
fi

# The Supported Models page is generated, so freeze the current registry's.
yarn generate-models
yarn docusaurus docs:version $VERSION

# HEAD identifies a commit in the ExecuTorch repository.
find versioned_docs/version-$VERSION -type f \( -name "*.md" -o -name "*.mdx" \) \
  -exec sed -i "" "s|https://github\.com/software-mansion/react-native-executorch/blob/main/|https://github.com/software-mansion/react-native-executorch/blob/$SHA/|g" {} +

yarn prettier-api-reference

echo "Versioned $VERSION docs pinned to $SHA"
