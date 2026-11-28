import React, { useRef, useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Linking } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Ionicons } from '@expo/vector-icons';

const LARGURA_FOTO = 1024; // a foto é reduzida para ~1024 px antes de ir ao servidor (cerca de 150 KB)
const TEMPO_LIMITE_GPS_MS = 15000;

function comTempoLimite(promessa, ms) {
  return Promise.race([
    promessa,
    new Promise((_, rejeitar) => setTimeout(() => rejeitar(new Error('tempo esgotado')), ms)),
  ]);
}

// Câmera em tela cheia, dentro do próprio app. Como não existe botão de galeria,
// só é possível enviar uma foto tirada naquele instante. A localização é lida no
// momento do clique, junto com a foto: é ela que vai para o mapa.
export default function CameraTela({ onCapturar, onFechar }) {
  const cameraRef = useRef(null);
  const [permissao, pedirPermissao] = useCameraPermissions();
  const [pronta, setPronta] = useState(false);
  const [processando, setProcessando] = useState(false);

  // Pede a permissão de localização assim que a câmera abre, para não atrasar o clique
  useEffect(() => {
    Location.requestForegroundPermissionsAsync().catch(() => {});
  }, []);

  const tirarFoto = async () => {
    if (!pronta || processando || !cameraRef.current) return;
    setProcessando(true);
    try {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Localização necessária', 'Sem a localização não dá para registrar onde está o lixo.');
        return;
      }

      // A localização é pedida no instante do clique, em paralelo com a captura da foto
      const promessaLocal = comTempoLimite(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        TEMPO_LIMITE_GPS_MS
      );
      promessaLocal.catch(() => {}); // evita aviso se a captura falhar antes

      const original = await cameraRef.current.takePictureAsync({ quality: 0.5 });
      let posicao;
      try {
        posicao = await promessaLocal;
      } catch (e) {
        Alert.alert('Sem localização', 'Não consegui descobrir onde você está. Vá para um local aberto e tente de novo.');
        return;
      }

      // Reduz a foto: menos dados para enviar e para guardar no banco
      const contexto = ImageManipulator.manipulate(original.uri);
      contexto.resize({ width: LARGURA_FOTO });
      const imagem = await contexto.renderAsync();
      const reduzida = await imagem.saveAsync({ format: SaveFormat.JPEG, compress: 0.6, base64: true });

      onCapturar({
        uri: reduzida.uri,
        base64: reduzida.base64,
        lat: posicao.coords.latitude,
        lng: posicao.coords.longitude,
        capturadaEm: Date.now(),
      });
    } catch (erro) {
      Alert.alert('Não foi possível tirar a foto', 'Tente de novo.');
    } finally {
      setProcessando(false);
    }
  };

  const botaoFechar = (
    <TouchableOpacity style={styles.fechar} onPress={onFechar} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
      <Ionicons name="close" size={24} color="#fff" />
    </TouchableOpacity>
  );

  if (!permissao) {
    return <View style={styles.tela}>{botaoFechar}</View>;
  }

  if (!permissao.granted) {
    return (
      <View style={[styles.tela, styles.centro]}>
        {botaoFechar}
        <Ionicons name="camera-outline" size={44} color="#fff" />
        <Text style={styles.mensagem}>
          Para provar que o lixo existe, o app precisa usar a câmera. Não é possível enviar fotos da galeria.
        </Text>
        {permissao.canAskAgain ? (
          <TouchableOpacity style={styles.botaoPermissao} onPress={pedirPermissao}>
            <Text style={styles.botaoPermissaoTexto}>Permitir câmera</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.botaoPermissao} onPress={() => Linking.openSettings()}>
            <Text style={styles.botaoPermissaoTexto}>Abrir configurações</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  return (
    <View style={styles.tela}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing="back"
        onCameraReady={() => setPronta(true)}
        onMountError={() => Alert.alert('Câmera indisponível', 'Não consegui abrir a câmera neste aparelho.')}
      />

      {botaoFechar}

      <View style={styles.dica}>
        <Text style={styles.dicaTexto}>Fotografe o lixo. Sua localização é registrada no momento da foto.</Text>
      </View>

      <View style={styles.rodape}>
        <TouchableOpacity style={styles.disparo} onPress={tirarFoto} disabled={!pronta || processando}>
          {processando ? <ActivityIndicator color="#e14b3c" /> : <View style={styles.disparoMiolo} />}
        </TouchableOpacity>
        {!pronta && <Text style={styles.status}>Iniciando a câmera...</Text>}
        {processando && <Text style={styles.status}>Processando a foto...</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tela: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
  },
  centro: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  fechar: {
    position: 'absolute',
    top: 50,
    left: 16,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  dica: {
    position: 'absolute',
    top: 100,
    left: 20,
    right: 20,
    alignItems: 'center',
  },
  dicaTexto: {
    color: '#fff',
    fontSize: 13,
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    overflow: 'hidden',
  },
  rodape: {
    position: 'absolute',
    bottom: 44,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  disparo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disparoMiolo: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#fff',
  },
  status: {
    color: '#fff',
    fontSize: 12,
    marginTop: 10,
  },
  mensagem: {
    color: '#fff',
    fontSize: 15,
    textAlign: 'center',
    marginVertical: 16,
  },
  botaoPermissao: {
    backgroundColor: '#e14b3c',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 22,
  },
  botaoPermissaoTexto: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
});
