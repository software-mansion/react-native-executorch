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
        name="classification/index"
        options={{
          drawerLabel: 'Classification',
          title: 'Classification',
        }}
      />
      <Drawer.Screen
        name="imageEmbeddings/index"
        options={{
          drawerLabel: 'Image Embeddings',
          title: 'Image Embeddings',
        }}
      />
      <Drawer.Screen
        name="gemmaEmbeddings/index"
        options={{
          drawerLabel: 'EmbeddingGemma 2',
          title: 'EmbeddingGemma 2',
        }}
      />
      <Drawer.Screen
        name="detection/index"
        options={{
          drawerLabel: 'Object Detection',
          title: 'Object Detection',
        }}
      />
      <Drawer.Screen
        name="styleTransfer/index"
        options={{
          drawerLabel: 'Style Transfer',
          title: 'Style Transfer',
        }}
      />
      <Drawer.Screen
        name="inpainting/index"
        options={{
          drawerLabel: 'Image Inpainting',
          title: 'Image Inpainting',
        }}
      />
      <Drawer.Screen
        name="textToImage/index"
        options={{
          drawerLabel: 'Text to Image',
          title: 'Text to Image',
        }}
      />
      <Drawer.Screen
        name="segmentation/index"
        options={{
          drawerLabel: 'Semantic Segmentation',
          title: 'Semantic Segmentation',
        }}
      />
      <Drawer.Screen
        name="keypoint/index"
        options={{
          drawerLabel: 'Keypoint Detection',
          title: 'Keypoint Detection',
        }}
      />
      <Drawer.Screen
        name="depthEstimation/index"
        options={{
          drawerLabel: 'Depth Estimation',
          title: 'Depth Estimation',
        }}
      />
      <Drawer.Screen
        name="instanceSegmentation/index"
        options={{
          drawerLabel: 'Instance Segmentation',
          title: 'Instance Segmentation',
        }}
      />
      <Drawer.Screen
        name="ocr/index"
        options={{
          drawerLabel: 'OCR',
          title: 'OCR',
        }}
      />
      <Drawer.Screen
        name="inspect/index"
        options={{
          drawerLabel: 'Model Inspector',
          title: 'Model Inspector',
        }}
      />
    </Drawer>
  );
}
