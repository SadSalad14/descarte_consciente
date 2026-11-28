// Tipos de lixo usados na denúncia e na visualização das fotos (fonte única).
// Os ids são os mesmos aceitos pelo servidor (TIPOS_LIXO_VALIDOS no app.py).
//
// Cada categoria aponta para o caminhão mais indicado. Troque "imagem: null" por
// "imagem: require('./assets/nome-do-arquivo.png')" quando o grupo subir as fotos
// reais dos caminhões no Snack (aba de assets). Até lá, aparece um ícone no lugar.
export const TIPOS_LIXO = [
  { id: 'domestico', label: 'Doméstico / Orgânico', caminhao: 'Caminhão Compactador', imagem: null },
  { id: 'entulho', label: 'Entulho / Construção', caminhao: 'Caminhão Caçamba', imagem: null },
  { id: 'reciclavel', label: 'Reciclável', caminhao: 'Caminhão de Coleta Seletiva', imagem: null },
  { id: 'volumoso', label: 'Volumoso (móveis, eletro)', caminhao: 'Caminhão Baú / Munck', imagem: null },
  { id: 'perigoso', label: 'Perigoso / Eletrônico', caminhao: 'Caminhão Especializado', imagem: null },
];
