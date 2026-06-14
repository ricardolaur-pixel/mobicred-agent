const axios = require('axios');
const config = require('../config');

class DataCrazyService {
  async send(conversationId, body) {
    try {
      await axios.post(
        `${config.datacrazy.baseUrl}/conversations/${conversationId}/messages`,
        { body, isInternal: false },
        { headers: { Authorization: `Bearer ${config.datacrazy.token}` } }
      );
      console.log(`[DataCrazy] ✉️  Conv ${conversationId} → "${body.substring(0, 60)}..."`);
    } catch (err) {
      console.error('[DataCrazy] Erro ao enviar mensagem:', err.response?.data || err.message);
    }
  }
}

module.exports = new DataCrazyService();
