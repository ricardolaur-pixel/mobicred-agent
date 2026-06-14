require('dotenv').config();
const { createServer } = require('./src/server');

const PORT = process.env.PORT || 3000;
const server = createServer();

server.listen(PORT, () => {
  console.log(`🚀 Mobicred Agent rodando na porta ${PORT}`);
  console.log(`📡 Webhook: POST http://localhost:${PORT}/webhook`);
  console.log(`❤️  Health:  GET  http://localhost:${PORT}/health`);
});
