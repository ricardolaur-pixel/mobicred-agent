const axios = require('axios');
const config = require('../config');

class SomaService {
  constructor() {
    this.baseUrl = config.soma.baseUrl;
    this._token = null;
    this._tokenExpiry = 0;
  }

  async getToken() {
    if (this._token && Date.now() < this._tokenExpiry) return this._token;

    const { data } = await axios.post(`${this.baseUrl}/auth/oauth/token`, {
      grantType: 'client_credentials',
      clientId: config.soma.clientId,
      clientSecret: config.soma.clientSecret,
    });

    this._token = data.access_token || data.accessToken;
    this._tokenExpiry = Date.now() + 25 * 60 * 1000; // renova antes dos 30min
    console.log('[SOMA] Token renovado.');
    return this._token;
  }

  async req(method, path, body = null) {
    const token = await this.getToken();
    try {
      const { data } = await axios({
        method,
        url: `${this.baseUrl}${path}`,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        data: body,
      });
      return { ok: true, data };
    } catch (err) {
      const errData = err.response?.data;
      const msg = errData?.message || errData?.error || err.message;
      console.error(`[SOMA] ${method.toUpperCase()} ${path} →`, msg, errData);
      return { ok: false, error: msg, details: errData };
    }
  }

  async consultar({ cpf, nome, celular, dataNascimento }) {
    return this.req('POST', '/v2/privado/externo/consultas/', {
      bancarizadora: config.soma.bancarizadora,
      cpf: cpf.replace(/\D/g, ''),
      nome,
      celular: celular.replace(/\D/g, ''),
      ...(dataNascimento && { dataNascimento }),
    });
  }

  async simular({ consultaId, tipoCalculo = 'VALOR_PARCELA', valor, parcelas }) {
    return this.req('POST', '/v2/privado/externo/simulacoes/', {
      bancarizadora: config.soma.bancarizadora,
      consultaId,
      tipoCalculo,
      valor,
      ...(parcelas && { parcelas }),
      comSeguro: true,
    });
  }

  async salvarCliente(payload) {
    return this.req('POST', '/v2/externo/clientes/', payload);
  }

  async criarProposta({ clienteId, consultaId, simulacaoId, contaBancariaId }) {
    return this.req('POST', '/v2/privado/externo/propostas/', {
      bancarizadora: config.soma.bancarizadora,
      clienteId,
      consultaId,
      simulacaoId,
      contaBancariaId,
    });
  }

  async buscarProposta(propostaId) {
    return this.req('GET', `/v2/privado/externo/propostas/${propostaId}`);
  }
}

module.exports = new SomaService();
