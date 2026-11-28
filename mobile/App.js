import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Platform, ActivityIndicator, Alert } from 'react-native';
import * as Location from 'expo-location';
import Gui from './Gui';
import DenunciaModal from './DenunciaModal';
import PerfilModal from './PerfilModal';
import FotosModal from './FotosModal';
import {
  buscarHeatmap,
  buscarPontosColeta,
  enviarDenuncia,
  enviarPontoColeta,
  carregarSessao,
  buscarPerfil,
} from './api';

// react-native-maps só roda em Android/iOS nativo — no preview Web do Snack
// ele quebra. Importamos condicionalmente pra não travar quem abrir o link no navegador.
let MapView, Heatmap, Marker, Circle;
if (Platform.OS !== 'web') {
  const Maps = require('react-native-maps');
  MapView = Maps.default;
  Heatmap = Maps.Heatmap;
  Marker = Maps.Marker;
  Circle = Maps.Circle;
}

// A partir de quantas denúncias no mesmo local ele "sobe de categoria"
// e passa a aparecer no heatmap colorido. Antes disso, é só uma mancha branca neutra.
const LIMITE_DESTAQUE = 3;

// (O endereço do servidor e todas as chamadas a ele ficam no api.js.)

// Tocar no mapa abre as fotos da mancha mais próxima, se estiver a até este raio do toque
const RAIO_TOQUE_METROS = 250;

function distanciaMetros(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export default function App() {
  const [pontosHeatmap, setPontosHeatmap] = useState([]);
  const [pontosColeta, setPontosColeta] = useState([]);
  const [carregandoDados, setCarregandoDados] = useState(true);
  const [localizacao, setLocalizacao] = useState('Carregando localização...');
  const [regiao, setRegiao] = useState(null); // null enquanto não sabemos onde o usuário está
  const [modalVisivel, setModalVisivel] = useState(false);
  const [usuario, setUsuario] = useState(null); // nome de quem está logado (null = sem login)
  const [perfilVisivel, setPerfilVisivel] = useState(false);
  const [avisoPerfil, setAvisoPerfil] = useState(null);
  const [localSelecionado, setLocalSelecionado] = useState(null); // mancha tocada, para ver as fotos
  const [heading, setHeading] = useState(0); // rotação atual do mapa (0 = norte pra cima)
  const mapRef = useRef(null); // permite mover o mapa por código (animateToRegion)

  // Busca os dados reais do backend. Chamada de novo depois de cada denúncia/ponto
  // enviado, pra manter o mapa sincronizado com o banco.
  const buscarDados = async () => {
    try {
      const [dadosHeatmap, dadosPontos] = await Promise.all([buscarHeatmap(), buscarPontosColeta()]);
      setPontosHeatmap(dadosHeatmap.pontos || []);
      setPontosColeta(dadosPontos.pontos || []);
    } catch (erro) {
      Alert.alert('Sem conexão com o servidor', erro.message);
    } finally {
      setCarregandoDados(false);
    }
  };

  // Ao abrir o app, recupera o login guardado no celular e confere se o token ainda vale
  const restaurarSessao = async () => {
    const sessao = await carregarSessao();
    if (!sessao) return;
    setUsuario(sessao.usuario); // já mostra o ícone de perfil como conectado
    try {
      await buscarPerfil();
    } catch (erro) {
      if (erro.status === 401) setUsuario(null); // sessão vencida ou conta excluída
      // sem internet (status 0): mantém o login, a pessoa tenta de novo depois
    }
  };

  const buscarLocalizacaoAtual = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setLocalizacao('Localização indisponível');
      setRegiao({
        latitude: -8.0578,
        longitude: -34.8829,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      });
      return;
    }

    const posicao = await Location.getCurrentPositionAsync({});
    const { latitude, longitude } = posicao.coords;

    const novaRegiao = { latitude, longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 };
    setRegiao(novaRegiao);
    // initialRegion só vale na 1ª vez; pra "voltar pra mim" precisamos mover o mapa manualmente
    if (mapRef.current) {
      mapRef.current.animateToRegion(novaRegiao, 600);
    }

    // Reverse geocoding: transforma lat/lng em endereço legível pra mostrar na pill
    const [endereco] = await Location.reverseGeocodeAsync({ latitude, longitude });
    if (endereco) {
      const partes = [endereco.district || endereco.street, endereco.city].filter(Boolean);
      setLocalizacao(partes.join(', ') || 'Localização atual');
    } else {
      setLocalizacao('Localização atual');
    }
  };

  // Lê a rotação da câmera depois que o usuário mexe no mapa, pra girar a seta da bússola
  const atualizarHeading = async () => {
    if (!mapRef.current) return;
    const camera = await mapRef.current.getCamera();
    setHeading(camera?.heading || 0);
  };

  // Toque na bússola: volta o mapa pra posição "norte pra cima"
  const apontarParaNorte = () => {
    if (mapRef.current) {
      mapRef.current.animateCamera({ heading: 0, pitch: 0 }, { duration: 400 });
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'web') {
      buscarLocalizacaoAtual();
      buscarDados();
      restaurarSessao();
    }
  }, []);

  // Envia a denúncia/ponto pelo api.js. Devolve true se o servidor aceitou
  // (o DenunciaModal usa isso para fechar a janela e iniciar a espera de 50 s).
  const handleEnviarModal = async (dados) => {
    try {
      if (dados.tipo === 'denuncia') {
        await enviarDenuncia({
          lat: dados.lat,
          lng: dados.lng,
          tipo_lixo: dados.tipo_lixo,
          descricao: dados.descricao,
          foto_base64: dados.foto_base64,
        });
      } else {
        await enviarPontoColeta({
          nome: dados.nome,
          lat: dados.lat,
          lng: dados.lng,
          tipo: dados.tipoPonto,
        });
      }

      // Recarrega do servidor pra pegar o heatmap já recalculado (DBSCAN) e a lista atualizada
      await buscarDados();
      return true;
    } catch (erro) {
      if (erro.status === 401) {
        // Sessão vencida: manda a pessoa entrar de novo
        setUsuario(null);
        setModalVisivel(false);
        setAvisoPerfil('Sua sessão expirou. Entre novamente para continuar.');
        setPerfilVisivel(true);
      } else {
        Alert.alert(erro.status === 429 ? 'Aguarde um pouco' : 'Não foi possível enviar', erro.message);
      }
      return false;
    }
  };

  // Sino vermelho: só quem está logado pode denunciar
  const handleDenunciar = () => {
    if (usuario) {
      setModalVisivel(true);
    } else {
      setAvisoPerfil('Entre ou crie uma conta para denunciar e informar pontos de coleta.');
      setPerfilVisivel(true);
    }
  };

  // Toque no mapa: acha o local (mancha ou círculo) mais próximo e abre as fotos dele
  const handleToqueNoMapa = (coordenada) => {
    let maisProximo = null;
    let menorDistancia = Infinity;
    pontosHeatmap.forEach((p) => {
      const d = distanciaMetros(coordenada.latitude, coordenada.longitude, p.lat, p.lng);
      if (d < menorDistancia) {
        menorDistancia = d;
        maisProximo = p;
      }
    });
    if (!maisProximo || menorDistancia > RAIO_TOQUE_METROS) return;
    if (!maisProximo.fotos || maisProximo.fotos.length === 0) return; // denúncias antigas, sem foto

    if (!usuario) {
      // As fotos só podem ser vistas por quem está logado
      setAvisoPerfil('Entre ou crie uma conta para ver as fotos das denúncias.');
      setPerfilVisivel(true);
      return;
    }
    setLocalSelecionado(maisProximo);
  };

  const handlePerfil = () => {
    setAvisoPerfil(null);
    setPerfilVisivel(true);
  };

  const pontosDestacados = pontosHeatmap.filter((p) => p.num_denuncias >= LIMITE_DESTAQUE);
  const pontosNaoDestacados = pontosHeatmap.filter((p) => p.num_denuncias < LIMITE_DESTAQUE);

  if (Platform.OS === 'web') {
    return (
      <View style={styles.avisoContainer}>
        <Text style={styles.avisoTexto}>
          Este app usa mapas nativos — abra pelo Expo Go no celular (QR code) para visualizar.
        </Text>
      </View>
    );
  }

  if (!regiao) {
    return (
      <View style={styles.avisoContainer}>
        <ActivityIndicator color="#fff" size="large" />
        <Text style={[styles.avisoTexto, { marginTop: 12 }]}>Buscando sua localização...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={regiao}
        showsUserLocation={true}
        showsMyLocationButton={false}
        showsCompass={false}
        onRegionChangeComplete={atualizarHeading}
        onPress={(e) => handleToqueNoMapa(e.nativeEvent.coordinate)}
      >
        {pontosDestacados.length > 0 && (
          <Heatmap
            points={pontosDestacados.map((p) => ({
              latitude: p.lat,
              longitude: p.lng,
              weight: p.weight,
            }))}
            radius={50}
            opacity={0.7}
          />
        )}

        {pontosNaoDestacados.map((p, i) => (
          <Circle
            key={`nao-destacado-${i}`}
            center={{ latitude: p.lat, longitude: p.lng }}
            radius={60}
            fillColor="rgba(255,255,255,0.6)"
            strokeColor="rgba(200,200,200,0.8)"
            strokeWidth={1}
          />
        ))}

        {pontosColeta.map((ponto, i) => (
          <Marker
            key={i}
            coordinate={{ latitude: ponto.lat, longitude: ponto.lng }}
            title={ponto.nome}
            description={ponto.tipo}
            pinColor="green"
          />
        ))}
      </MapView>

      {/* Camada de interface por cima do mapa — ver Gui.js */}
      <Gui
        localizacao={localizacao}
        heading={heading}
        onBussolaPress={apontarParaNorte}
        onRessincronizarPress={buscarLocalizacaoAtual}
        logado={!!usuario}
        onPerfilPress={handlePerfil}
        onDenunciarPress={handleDenunciar}
      />

      <DenunciaModal
        visivel={modalVisivel}
        onFechar={() => setModalVisivel(false)}
        onEnviar={handleEnviarModal}
      />

      <FotosModal
        visivel={!!localSelecionado}
        onFechar={() => setLocalSelecionado(null)}
        local={localSelecionado}
      />

      <PerfilModal
        visivel={perfilVisivel}
        onFechar={() => setPerfilVisivel(false)}
        usuario={usuario}
        onSessaoMudou={setUsuario}
        aviso={avisoPerfil}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  avisoContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#111',
  },
  avisoTexto: {
    color: '#fff',
    textAlign: 'center',
    fontSize: 16,
  },
});
