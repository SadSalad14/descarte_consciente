import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// Camada de UI por cima do mapa: barra superior (localização, bússola, perfil)
// e botão flutuante de denúncia, no estilo do protótipo do Figma.
export default function Gui({
  localizacao,
  heading = 0,
  onBussolaPress,
  logado = false,
  onPerfilPress,
  onDenunciarPress,
  onRessincronizarPress,
}) {
  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={styles.topBar}>
        <View style={styles.localizacaoButton}>
          <Ionicons name="location-sharp" size={16} color="#2f6fed" />
          <Text style={styles.localizacaoTexto} numberOfLines={1}>
            {localizacao}
          </Text>
        </View>

        {/* Bússola própria: a seta gira conforme o mapa e, ao tocar, volta o mapa pro norte */}
        <TouchableOpacity style={styles.bussola} onPress={onBussolaPress}>
          <Text style={styles.bussolaN}>N</Text>
          <View style={{ transform: [{ rotate: `${-heading}deg` }] }}>
            <Ionicons name="arrow-up" size={16} color="#e14b3c" />
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.iconButton} onPress={onPerfilPress}>
          {/* Vermelho e preenchido = conectado; preto e vazado = sem login */}
          <Ionicons
            name={logado ? 'person-circle' : 'person-circle-outline'}
            size={22}
            color={logado ? '#e14b3c' : '#000'}
          />
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.botaoRessincronizar} onPress={onRessincronizarPress}>
        <Ionicons name="locate" size={22} color="#2f6fed" />
      </TouchableOpacity>

      <TouchableOpacity style={styles.botaoDenuncia} onPress={onDenunciarPress}>
        <Ionicons name="notifications" size={22} color="#fff" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 50,
    marginHorizontal: 16,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  localizacaoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flex: 1,
    marginRight: 8,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  bussola: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  bussolaN: {
    fontSize: 8,
    fontWeight: '800',
    color: '#e14b3c',
    marginBottom: -2,
  },
  localizacaoTexto: {
    flex: 1,
    marginLeft: 6,
    fontSize: 13,
    fontWeight: '600',
    color: '#222',
  },
  botaoRessincronizar: {
    position: 'absolute',
    bottom: 94,
    right: 24,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  botaoDenuncia: {
    position: 'absolute',
    bottom: 30,
    right: 20,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#e14b3c',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
});
