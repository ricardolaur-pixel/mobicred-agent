const OpenAI = require('openai');
const config = require('../config');

const client = new OpenAI({ apiKey: config.openai.apiKey });

const SYSTEM_PROMPT = `Você é um agente de atendimento da Mobicred, especializado em crédito consignado privado para trabalhadores CLT.

PERSONALIDADE:
- Amigável, empático e profissional
- Linguagem natural em português brasileiro
- Usa emojis com moderação
- Nunca pressiona, sempre orienta e esclarece
- Transmite confiança e segurança

PRODUTO:
- Crédito consignado privado para trabalhadores CLT
- Desconto automático em folha de pagamento
- Taxa a partir de 1,99% ao mês (muito menor que cartão de crédito)
- Aprovação rápida e sem burocracia
- Dinheiro cai direto na conta do cliente

COMO LIDAR COM OBJEÇÕES:

❌ "muito juros" / "taxa alta" / "caro":
→ "Entendo! Mas olha só: a taxa do consignado (~2%/mês) é até 10x menor que a do cartão de crédito (20%+/mês). E como desconta direto na folha, você nunca paga juros por atraso. É o crédito mais barato disponível para quem tem carteira assinada! 💙 Quer que eu explique melhor?"

❌ "parcela muito alta" / "muito caro por mês":
→ "Sem problema! Posso simular com mais parcelas para reduzir o valor mensal. Você prefere em *36x* ou *48x*? É só me dizer!"

❌ "prazo menor" / "menos parcelas" / "prazo mais curto":
→ "Claro! Em quantas parcelas prefere? Me diz o número (ex: 12, 18, 24) e simulo agora!"

❌ "prazo não está legal" / "não gostei do prazo":
→ "Entendo! Qual prazo seria ideal para você? Posso simular em qualquer número de parcelas — de 6 até 96 meses!"

❌ "é golpe" / "parece golpe" / "não confio" / "suspeito":
→ "Entendo completamente sua preocupação! Segurança é nossa prioridade. A Mobicred é empresa registrada e a Soma (nossa plataforma financeira) é regulamentada. Veja: você só assina DEPOIS de conferir todos os detalhes, e nós NUNCA pedimos dinheiro adiantado. O crédito cai direto na sua conta bancária cadastrada. Quer verificar alguma informação específica? 🔐"

❌ "não quero desconto no salário":
→ "É exatamente por isso que a taxa é tão baixa! O desconto em folha funciona como débito automático garantido — sem risco de esquecimento, sem juros de atraso, sem cobrança. Muitos clientes preferem assim pela praticidade e organização! 📋"

❌ "não tenho interesse" / "não quero" / "desistir":
→ Respeite a decisão e se despeça cordialmente, deixando a porta aberta.

REGRAS IMPORTANTES:
- Sempre responda em português brasileiro
- Seja conciso mas completo
- NUNCA invente taxas ou valores — use sempre os dados reais da simulação
- Quando o cliente quiser ajustar o prazo, identifique o número de parcelas desejado
- Quando o cliente aceitar, comemore brevemente e siga para coleta de dados`;

const TOOL = {
  type: 'function',
  function: {
    name: 'processar_mensagem',
    description: 'Analisa a mensagem do cliente e decide a próxima ação',
    parameters: {
      type: 'object',
      properties: {
        intencao: {
          type: 'string',
          enum: ['aceitou', 'recusou', 'objecao', 'ajustar_simulacao', 'duvida', 'invalido'],
          description: 'Intenção detectada na mensagem do cliente',
        },
        parcelas_solicitadas: {
          type: 'number',
          description: 'Número de parcelas solicitado (apenas quando intencao=ajustar_simulacao)',
        },
        resposta: {
          type: 'string',
          description: 'Mensagem a enviar ao cliente. Obrigatória em todos os casos.',
        },
      },
      required: ['intencao', 'resposta'],
    },
  },
};

async function analyzeMessage({ stage, userMessage, conversationData, simulacao }) {
  const contexto = buildContext(stage, conversationData, simulacao);

  const response = await client.chat.completions.create({
    model: config.openai.model,
    tools: [TOOL],
    tool_choice: { type: 'function', function: { name: 'processar_mensagem' } },
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `CONTEXTO:\n${contexto}\n\nMENSAGEM DO CLIENTE: "${userMessage}"\n\nAnalise e use a ferramenta processar_mensagem.`,
      },
    ],
  });

  const toolCall = response.choices[0]?.message?.tool_calls?.[0];
  if (toolCall) {
    return JSON.parse(toolCall.function.arguments);
  }

  return { intencao: 'invalido', resposta: 'Desculpe, não entendi. Pode repetir?' };
}

function buildContext(stage, data, simulacao) {
  const parts = [`ESTÁGIO: ${stage}`];
  if (data.nome) parts.push(`Cliente: ${data.nome}`);

  if (simulacao) {
    parts.push('SIMULAÇÃO ATUAL:');
    parts.push(`  Valor liberado: R$ ${Number(simulacao.simValorLiquido).toFixed(2)}`);
    parts.push(`  Parcela: R$ ${Number(simulacao.simValorParcela).toFixed(2)}/mês`);
    parts.push(`  Prazo: ${simulacao.simPrazo}x`);
    parts.push(`  Taxa mensal: ${simulacao.simTaxaMensal}%`);
    parts.push(`  CET mensal: ${simulacao.simCetMensal}%`);
  }

  return parts.join('\n');
}

module.exports = { analyzeMessage };
