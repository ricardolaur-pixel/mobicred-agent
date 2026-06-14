module.exports = {
  soma: {
    baseUrl: 'https://api.somabp2.com.br',
    clientId: process.env.SOMA_CLIENT_ID,
    clientSecret: process.env.SOMA_CLIENT_SECRET,
    bancarizadora: 'UY3',
  },
  datacrazy: {
    baseUrl: 'https://api.g1.datacrazy.io/api/v1',
    token: process.env.DATACRAZY_TOKEN,
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
    model: 'gpt-4o',
  },
  empresa: {
    nome: 'Mobicred',
    cnpj: process.env.MOBICRED_CNPJ || '',
  },
};
