// Armazenamento em memória (para produção com múltiplas instâncias, migre para Redis)
const conversations = new Map();

const STAGES = {
  INICIO: 'INICIO',
  AGUARDANDO_CPF: 'AGUARDANDO_CPF',
  AGUARDANDO_NOME: 'AGUARDANDO_NOME',
  AGUARDANDO_CELULAR: 'AGUARDANDO_CELULAR',
  AGUARDANDO_NASCIMENTO: 'AGUARDANDO_NASCIMENTO',
  CONSULTANDO: 'CONSULTANDO',
  APRESENTANDO_PROPOSTA: 'APRESENTANDO_PROPOSTA',
  NEGOCIANDO: 'NEGOCIANDO',
  // Coleta de dados pessoais
  AGUARDANDO_EMAIL: 'AGUARDANDO_EMAIL',
  AGUARDANDO_MAE: 'AGUARDANDO_MAE',
  AGUARDANDO_PROFISSAO: 'AGUARDANDO_PROFISSAO',
  AGUARDANDO_SEXO: 'AGUARDANDO_SEXO',
  AGUARDANDO_ESTADO_CIVIL: 'AGUARDANDO_ESTADO_CIVIL',
  // Coleta de endereço
  AGUARDANDO_CEP: 'AGUARDANDO_CEP',
  AGUARDANDO_NUMERO: 'AGUARDANDO_NUMERO',
  AGUARDANDO_COMPLEMENTO: 'AGUARDANDO_COMPLEMENTO',
  // Coleta de conta bancária
  AGUARDANDO_BANCO: 'AGUARDANDO_BANCO',
  AGUARDANDO_AGENCIA: 'AGUARDANDO_AGENCIA',
  AGUARDANDO_CONTA: 'AGUARDANDO_CONTA',
  AGUARDANDO_DIGITO_CONTA: 'AGUARDANDO_DIGITO_CONTA',
  AGUARDANDO_TIPO_CONTA: 'AGUARDANDO_TIPO_CONTA',
  // Final
  GERANDO_PROPOSTA: 'GERANDO_PROPOSTA',
  CONCLUIDO: 'CONCLUIDO',
};

function getConversation(id) {
  if (!conversations.has(id)) {
    conversations.set(id, {
      id,
      stage: STAGES.INICIO,
      data: {},      // dados coletados do cliente
      soma: {},      // IDs e retornos da SOMA API
      simAtual: null, // última simulação
    });
  }
  return conversations.get(id);
}

function updateConversation(id, updates) {
  const conv = getConversation(id);
  const updated = { ...conv, ...updates };
  // Merge profundo para data e soma
  if (updates.data) updated.data = { ...conv.data, ...updates.data };
  if (updates.soma) updated.soma = { ...conv.soma, ...updates.soma };
  conversations.set(id, updated);
  return updated;
}

module.exports = { getConversation, updateConversation, STAGES };
