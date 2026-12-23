import { Drawer } from 'expo-router/drawer';
import { ColorPalette } from '../theme';
import React from 'react';

export default function Layout() {
  return (
    <Drawer
      screenOptions={{
        drawerActiveTintColor: ColorPalette.primary,
        drawerInactiveTintColor: '#888',
        headerTintColor: ColorPalette.primary,
        headerTitleStyle: { color: ColorPalette.primary },
      }}
    >
      <Drawer.Screen
        name="index"
        options={{
          drawerLabel: () => null,
          title: 'Main Menu',
          drawerItemStyle: { display: 'none' },
        }}
      />
      <Drawer.Screen
        name="tokenizer/index"
        options={{
          drawerLabel: 'Tokenizer',
          title: 'Tokenizer',
        }}
      />
      <Drawer.Screen
        name="text-embeddings/index"
        options={{
          drawerLabel: 'Text Embeddings',
          title: 'Text Embeddings',
        }}
      />
      <Drawer.Screen
        name="colbert/index"
        options={{
          drawerLabel: 'ColBERT Retrieval',
          title: 'ColBERT Retrieval',
        }}
      />
      <Drawer.Screen
        name="gemma-search/index"
        options={{ drawerLabel: 'EmbeddingGemma Search', title: 'EmbeddingGemma Search' }}
      />
      <Drawer.Screen
        name="decision-making/index"
        options={{ drawerLabel: 'Decision Making', title: 'Decision Making' }}
      />
      <Drawer.Screen
        name="privacy-filter/index"
        options={{
          drawerLabel: 'Privacy Filter',
          title: 'Privacy Filter',
        }}
      />
      <Drawer.Screen
        name="translation/index"
        options={{
          drawerLabel: 'Translation',
          title: 'Translation',
        }}
      />
      <Drawer.Screen
        name="llm/index"
        options={{
          drawerLabel: 'LLM',
          title: 'LLM',
        }}
      />
      <Drawer.Screen
        name="structured-output/index"
        options={{ drawerLabel: 'Structured Output', title: 'Structured Output' }}
      />
      <Drawer.Screen
        name="constrained-decoding/index"
        options={{
          drawerLabel: 'Potion Lab',
          title: 'Constrained Decoding',
        }}
      />
    </Drawer>
  );
}
