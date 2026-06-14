const axios = require('axios');

async function buscarCep(cep) {
  const limpo = cep.replace(/\D/g, '');
  if (limpo.length !== 8) return null;

  try {
    const { data } = await axios.get(`https://viacep.com.br/ws/${limpo}/json/`, { timeout: 5000 });
    if (data.erro) return null;

    return {
      cep: limpo,
      rua: data.logradouro || '',
      bairro: data.bairro || '',
      cidade: data.localidade || '',
      uf: data.uf || '',
      cidadeIbge: parseInt(data.ibge),
      estadoIbge: parseInt(data.ibge.substring(0, 2)),
    };
  } catch {
    return null;
  }
}

module.exports = { buscarCep };
