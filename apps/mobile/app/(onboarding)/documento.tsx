import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { Banner, Card } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { requireClientEnv } from '@/lib/env';
import { toUserMessage } from '@/lib/errors';
import { getFirebase } from '@/lib/firebase';
import { colors, radius, spacing, typography } from '@/lib/theme';
import { checkKycFile, uploadKycDocument, type KycFile } from '@/services/accounts';

interface SelectedFile extends KycFile {
  name: string;
}

const IMAGE_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  quality: 0.7,
  allowsEditing: false,
  exif: false,
};

function fromImage(asset: ImagePicker.ImagePickerAsset): SelectedFile {
  return {
    uri: asset.uri,
    mimeType: asset.mimeType ?? 'image/jpeg',
    size: asset.fileSize,
    name: asset.fileName ?? 'Foto do documento',
  };
}

export default function KycDocumentScreen() {
  const router = useRouter();
  const account = useAccount();
  const [file, setFile] = useState<SelectedFile | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const select = (selected: SelectedFile) => {
    const invalid = checkKycFile(selected);
    setError(invalid);
    setFile(invalid ? null : selected);
  };

  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError(
        'Permita o acesso à câmera nas configurações do aparelho para fotografar o documento.',
      );
      return;
    }
    const result = await ImagePicker.launchCameraAsync(IMAGE_OPTIONS);
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset) select(fromImage(asset));
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync(IMAGE_OPTIONS);
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset) select(fromImage(asset));
  };

  const pickPdf = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset) {
      select({
        uri: asset.uri,
        mimeType: asset.mimeType ?? 'application/pdf',
        size: asset.size,
        name: asset.name,
      });
    }
  };

  const upload = async () => {
    if (!file) return;
    setError(null);
    setProgress(0);
    try {
      await uploadKycDocument(getFirebase(), requireClientEnv(), account.uid, file, setProgress);
      router.back();
    } catch (err) {
      setError(toUserMessage(err));
      setProgress(null);
    }
  };

  const uploading = progress !== null;

  return (
    <Screen
      edges={['bottom']}
      footer={
        <Button
          title={
            uploading ? `Enviando… ${Math.round((progress ?? 0) * 100)}%` : 'Enviar para análise'
          }
          icon="cloud-upload"
          loading={uploading}
          disabled={!file}
          onPress={() => void upload()}
        />
      }
    >
      <Text style={typography.title}>Documento de identificação</Text>
      <Text style={typography.body}>
        Envie uma foto nítida do RG ou da CNH, com todos os dados legíveis, ou o PDF da CNH digital.
        Tamanho máximo: 10 MB.
      </Text>

      {error ? <Banner tone="danger" title={error} /> : null}

      {file ? (
        <Card>
          {file.mimeType.startsWith('image/') ? (
            <Image
              source={{ uri: file.uri }}
              style={styles.preview}
              resizeMode="contain"
              accessibilityLabel="Pré-visualização do documento"
            />
          ) : (
            <View style={styles.pdfRow}>
              <Ionicons name="document-text" size={28} color={colors.primary} />
              <Text style={[typography.bodyStrong, styles.flex]} numberOfLines={2}>
                {file.name}
              </Text>
            </View>
          )}
          <Button
            title="Trocar arquivo"
            variant="ghost"
            onPress={() => setFile(null)}
            disabled={uploading}
          />
        </Card>
      ) : (
        <View style={styles.options}>
          <Button
            title="Tirar foto"
            icon="camera"
            variant="secondary"
            onPress={() => void takePhoto()}
          />
          <Button
            title="Escolher da galeria"
            icon="images"
            variant="secondary"
            onPress={() => void pickImage()}
          />
          <Button
            title="Enviar PDF"
            icon="document-text"
            variant="secondary"
            onPress={() => void pickPdf()}
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  options: { gap: spacing.md },
  pdfRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  preview: {
    width: '100%',
    aspectRatio: 1.6,
    borderRadius: radius.md,
    backgroundColor: colors.background,
  },
});
