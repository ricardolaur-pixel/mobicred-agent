const { getConversation, updateConversation, STAGES } = require('../state/store');
const soma = require('../services/soma');
const datacrazy = require('../services/datacrazy');
const claude = require('../services/claude');
const { buscarCep } = require('../services/viaCep');

// Códigos BACEN dos principais bancos brasileiros
const BANCOS = {
  'BANCO DO BRASIL': '001', 'BB': '001',
  'BRADESCO': '237',
  'ITAU': '341', 'ITAÚ': '341', 'ITAÚ UNIBANCO': '341',
  'SANTANDER': '033',
  'CAIXA': '104', 'CEF': '104', 'CAIXA ECONOMICA': '104', 'CAIXA ECONÔMICA': '104',
  'NUBANK': '260', 'NU': '260', 'NU BANK': '260',
  'INTER': '077', 'BANCO INTER': '077',
  'C6': '336', 'C6 BANK': '336',
  'SICOOB': '756',
  'SICREDI': '748',
  'BTG': '208', 'BTG PACTUAL': '208',
  'ORIGINAL': '212', 'BANCO ORIGINAL': '212',
  'PAN': '623', 'BANCO PAN': '623',
  'BMG': '318', 'BANCO BMG': '318',
  'DAYCOVAL': '707',
  'NEON': '735',
  'SAFRA': '422', 'BANCO SAFRA': '422',
  'VOTORANTIM': '655', 'BV': '655', 'BANCO BV': '655',
  'MERCADO PAGO': '323',
  'PICPAY': '380',
  'STONE': '197',
  'WILL BANK': '280',
  'NEXT': '237',
  'SOFISA': '637',
};

function extrairBancoCodigo(texto) {
  const upper = texto.toUpperCase().trim();
  if (/^\d{3}$/.test(upper)) return upper; // código direto
  for (const [nome, codigo] of Object.entries(BANCOS)) {
    if (upper.includes(nome)) return codigo;
  }
  return null;
}

// Normaliza o payload do DataCrazy — tenta múltiplos formatos possíveis
function normalizeWebhook(body) {
  const conversationId =
    body.conversationId ||
    body.conversation_id ||
    body.conversation?.id ||
    body.chatId ||
    body.id;

  const messageText =
    body.message?.body ||
    body.message?.text ||
    body.message?.content ||
    body.body ||
    body.text ||
    body.content;

  const contactName =
    body.contact?.name ||
    body.from?.name ||
    body.contactName ||
    body.name;

  return {
    conversationId: conversationId ? String(conversationId) : null,
    messageText: messageText ? String(messageText).trim() : null,
    contactName: contactName ? String(contactName).trim() : null,
  };
}

async function handleWebhook(payload) {
  const { conversationId, messageText, contactName } = normalizeWebhook(payload);

  if (!conversationId || !messageText) {
    console.log('[Agent] Payload sem conversationId ou mensagem — ignorado.');
    return;
  }

  console.log(`[Agent] 💬 Conv ${conversationId}: "${messageText}"`);
  await processStage(conversationId, messageText, contactName);
}

// Envia mensagem e loga
async function send(conversationId, message) {
  await datacrazy.send(conversationId, message);
}

async function processStage(conversationId, message, contactName) {
  const conv = getConversation(conversationId);
  const { stage, data, soma: somaData, simAtual } = conv;

  console.log(`[Agent] Estágio: ${stage}`);

  switch (stage) {

    // ─── INÍCIO ────────────────────────────────────────────────────────────
    case STAGES.INICIO: {
      const primeiroNome = contactName ? `, *${contactName.split(' ')[0]}*` : '';
      await send(conversationId,
        `Olá${primeiroNome}! 👋\n\n` +
        `Sou a assistente virtual da *Mobicred* e posso verificar agora mesmo se você tem crédito consignado disponível!\n\n` +
        `💙 Rápido, sem burocracia e com a *menor taxa do mercado*.\n\n` +
        `Para começar, me informe seu *CPF* (só os números):`
      );
      updateConversation(conversationId, { stage: STAGES.AGUARDANDO_CPF });
      break;
    }

    // ─── CPF ───────────────────────────────────────────────────────────────
    case STAGES.AGUARDANDO_CPF: {
      const cpf = message.replace(/\D/g, '');
      if (cpf.length !== 11 || !validarCpf(cpf)) {
        await send(conversationId, '❌ CPF inválido. Por favor, informe um CPF válido com 11 dígitos:');
        return;
      }
      updateConversation(conversationId, { data: { cpf }, stage: STAGES.AGUARDANDO_NOME });
      await send(conversationId, `✅ CPF recebido!\n\nQual é o seu *nome completo*?`);
      break;
    }

    // ─── NOME ──────────────────────────────────────────────────────────────
    case STAGES.AGUARDANDO_NOME: {
      const nome = message.trim();
      if (nome.split(' ').filter(Boolean).length < 2) {
        await send(conversationId, '📝 Por favor, informe seu *nome completo* (nome e sobrenome):');
        return;
      }
      updateConversation(conversationId, { data: { nome }, stage: STAGES.AGUARDANDO_CELULAR });
      const primeiroNome = nome.split(' ')[0];
      await send(conversationId, `Prazer, *${primeiroNome}*! 😊\n\nQual o seu *celular* com DDD? (ex: 11 99999-9999)`);
      break;
    }

    // ─── CELULAR ───────────────────────────────────────────────────────────
    case STAGES.AGUARDANDO_CELULAR: {
      const celular = message.replace(/\D/g, '');
      if (celular.length < 10 || celular.length > 11) {
        await send(conversationId, '📱 Celular inválido. Informe com DDD (ex: 11 99999-9999):');
        return;
      }
      updateConversation(conversationId, { data: { celular }, stage: STAGES.AGUARDANDO_NASCIMENTO });
      await send(conversationId, `👍 Ótimo!\n\nQual é sua *data de nascimento*? (ex: 15/03/1985)`);
      break;
    }

    // ─── DATA DE NASCIMENTO ────────────────────────────────────────────────
    case STAGES.AGUARDANDO_NASCIMENTO: {
      const nascimento = parsarData(message);
      if (!nascimento) {
        await send(conversationId, '📅 Data inválida. Informe no formato *DD/MM/AAAA* (ex: 15/03/1985):');
        return;
      }
      updateConversation(conversationId, {
        data: { dataNascimento: nascimento },
        stage: STAGES.CONSULTANDO,
      });
      await send(conversationId, '⏳ Perfeito! Consultando sua margem disponível...');
      await realizarConsulta(conversationId);
      break;
    }

    // ─── APRESENTAÇÃO DA PROPOSTA / NEGOCIAÇÃO ─────────────────────────────
    case STAGES.APRESENTANDO_PROPOSTA:
    case STAGES.NEGOCIANDO: {
      const analise = await claude.analyzeMessage({
        stage,
        userMessage: message,
        conversationData: data,
        simulacao: simAtual,
      });

      console.log('[Claude] Análise:', analise);

      if (analise.intencao === 'aceitou') {
        updateConversation(conversationId, { stage: STAGES.AGUARDANDO_EMAIL });
        await send(conversationId,
          `🎉 *Ótima decisão, ${data.nome.split(' ')[0]}!*\n\n` +
          `Agora preciso de mais alguns dados para finalizar sua proposta. É rapidinho!\n\n` +
          `📧 Qual é o seu *e-mail*?`
        );
        return;
      }

      if (analise.intencao === 'recusou') {
        await send(conversationId,
          `Tudo bem! 😊 Se mudar de ideia ou quiser simular outra condição, é só me chamar.\n\n` +
          `Estamos sempre à disposição! Até logo! 👋`
        );
        updateConversation(conversationId, { stage: STAGES.CONCLUIDO });
        return;
      }

      if (analise.intencao === 'ajustar_simulacao') {
        const parcelas = analise.parcelas_solicitadas;
        if (parcelas) {
          await send(conversationId, `🔄 Simulando em *${parcelas}x*...`);
          await realizarSimulacao(conversationId, { parcelas });
        } else {
          await send(conversationId, analise.resposta);
          updateConversation(conversationId, { stage: STAGES.NEGOCIANDO });
        }
        return;
      }

      // Objeção, dúvida ou inválido — Claude já gerou a resposta
      await send(conversationId, analise.resposta);
      updateConversation(conversationId, { stage: STAGES.NEGOCIANDO });
      break;
    }

    // ─── COLETA: E-MAIL ────────────────────────────────────────────────────
    case STAGES.AGUARDANDO_EMAIL: {
      const email = message.trim().toLowerCase();
      if (!email.includes('@') || !email.includes('.')) {
        await send(conversationId, '📧 E-mail inválido. Informe um e-mail válido (ex: nome@email.com):');
        return;
      }
      updateConversation(conversationId, { data: { email }, stage: STAGES.AGUARDANDO_MAE });
      await send(conversationId, `✅\n\nQual o *nome completo da sua mãe*?`);
      break;
    }

    // ─── COLETA: NOME DA MÃE ───────────────────────────────────────────────
    case STAGES.AGUARDANDO_MAE: {
      const nomeMae = message.trim();
      if (nomeMae.split(' ').filter(Boolean).length < 2) {
        await send(conversationId, '📝 Por favor, informe o nome completo da sua mãe:');
        return;
      }
      updateConversation(conversationId, { data: { nomeMae }, stage: STAGES.AGUARDANDO_PROFISSAO });
      await send(conversationId, `✅\n\nQual é a sua *profissão*? (ex: Analista, Vendedor, Professor, Motorista...)`);
      break;
    }

    // ─── COLETA: PROFISSÃO ─────────────────────────────────────────────────
    case STAGES.AGUARDANDO_PROFISSAO: {
      const profissao = message.trim();
      if (!profissao || profissao.length < 2) {
        await send(conversationId, '📝 Informe sua profissão:');
        return;
      }
      updateConversation(conversationId, { data: { profissao }, stage: STAGES.AGUARDANDO_SEXO });
      await send(conversationId,
        `✅\n\n*Sexo biológico*?\n\n1️⃣ Masculino\n2️⃣ Feminino`
      );
      break;
    }

    // ─── COLETA: SEXO ──────────────────────────────────────────────────────
    case STAGES.AGUARDANDO_SEXO: {
      const msg = message.trim().toLowerCase();
      let sexo = null;
      if (msg === '1' || msg.startsWith('m') || msg.includes('masc')) sexo = 'MASCULINO';
      if (msg === '2' || msg.startsWith('f') || msg.includes('fem')) sexo = 'FEMININO';
      if (!sexo) {
        await send(conversationId, `Por favor, responda *1* para Masculino ou *2* para Feminino:`);
        return;
      }
      updateConversation(conversationId, { data: { sexo }, stage: STAGES.AGUARDANDO_ESTADO_CIVIL });
      await send(conversationId,
        `✅\n\n*Estado civil*?\n\n1️⃣ Solteiro(a)\n2️⃣ Casado(a)\n3️⃣ Divorciado(a)\n4️⃣ Viúvo(a)\n5️⃣ União Estável`
      );
      break;
    }

    // ─── COLETA: ESTADO CIVIL ──────────────────────────────────────────────
    case STAGES.AGUARDANDO_ESTADO_CIVIL: {
      const msg = message.trim().toLowerCase().split(' ')[0];
      const mapa = {
        '1': 'SOLTEIRO', 'solteiro': 'SOLTEIRO', 'solteira': 'SOLTEIRO',
        '2': 'CASADO', 'casado': 'CASADO', 'casada': 'CASADO',
        '3': 'DIVORCIADO', 'divorciado': 'DIVORCIADO', 'divorciada': 'DIVORCIADO',
        '4': 'VIUVO', 'viuvo': 'VIUVO', 'viúvo': 'VIUVO', 'viuva': 'VIUVO', 'viúva': 'VIUVO',
        '5': 'UNIAO_ESTAVEL', 'uniao': 'UNIAO_ESTAVEL', 'união': 'UNIAO_ESTAVEL',
      };
      const estadoCivil = mapa[msg];
      if (!estadoCivil) {
        await send(conversationId,
          `Por favor, escolha uma opção:\n1️⃣ Solteiro(a)\n2️⃣ Casado(a)\n3️⃣ Divorciado(a)\n4️⃣ Viúvo(a)\n5️⃣ União Estável`
        );
        return;
      }
      updateConversation(conversationId, { data: { estadoCivil }, stage: STAGES.AGUARDANDO_CEP });
      await send(conversationId,
        `✅ Dados pessoais completos!\n\n🏠 Agora o seu *endereço*.\n\nQual é o seu *CEP*? (só números)`
      );
      break;
    }

    // ─── COLETA: CEP ───────────────────────────────────────────────────────
    case STAGES.AGUARDANDO_CEP: {
      const cep = message.replace(/\D/g, '');
      if (cep.length !== 8) {
        await send(conversationId, '❌ CEP inválido. Informe os 8 dígitos (ex: 01310100):');
        return;
      }
      const endereco = await buscarCep(cep);
      if (!endereco) {
        await send(conversationId, '❌ CEP não encontrado. Verifique e tente novamente:');
        return;
      }
      updateConversation(conversationId, {
        data: { cep, enderecoBase: endereco },
        stage: STAGES.AGUARDANDO_NUMERO,
      });
      await send(conversationId,
        `✅ *${endereco.rua ? endereco.rua + ', ' : ''}${endereco.bairro} — ${endereco.cidade}/${endereco.uf}*\n\nQual o *número* do imóvel?`
      );
      break;
    }

    // ─── COLETA: NÚMERO ────────────────────────────────────────────────────
    case STAGES.AGUARDANDO_NUMERO: {
      const numero = message.trim();
      if (!numero) {
        await send(conversationId, 'Informe o número do imóvel:');
        return;
      }
      updateConversation(conversationId, { data: { endNumero: numero }, stage: STAGES.AGUARDANDO_COMPLEMENTO });
      await send(conversationId, `✅\n\nTem *complemento*? (Apto, Bloco, Casa, etc.)\nSe não tiver, responda *NÃO*:`);
      break;
    }

    // ─── COLETA: COMPLEMENTO ───────────────────────────────────────────────
    case STAGES.AGUARDANDO_COMPLEMENTO: {
      const msg = message.trim();
      const semComplemento = ['nao', 'não', 'n', '-', 'sem', 'nenhum'].includes(msg.toLowerCase());
      const complemento = semComplemento ? null : msg;
      updateConversation(conversationId, { data: { endComplemento: complemento }, stage: STAGES.AGUARDANDO_BANCO });
      await send(conversationId,
        `✅ Endereço salvo!\n\n🏦 Agora os *dados bancários*.\n\nQual é o seu *banco*?\n(ex: Bradesco, Itaú, Nubank, C6, Caixa...)`
      );
      break;
    }

    // ─── COLETA: BANCO ─────────────────────────────────────────────────────
    case STAGES.AGUARDANDO_BANCO: {
      const bancoNome = message.trim();
      const bancoCodigo = extrairBancoCodigo(bancoNome);
      if (!bancoCodigo) {
        await send(conversationId,
          `🏦 Banco não reconhecido. Informe o *nome do banco* ou o *código BACEN* (3 dígitos).\n\n` +
          `Exemplos: Bradesco, Itaú, Nubank, Santander, Caixa, Inter, C6...`
        );
        return;
      }
      updateConversation(conversationId, {
        data: { bancoCodigo, bancoNome },
        stage: STAGES.AGUARDANDO_AGENCIA,
      });
      await send(conversationId, `✅ *${bancoNome}* (código ${bancoCodigo})\n\nQual o número da *agência*? (sem dígito)`);
      break;
    }

    // ─── COLETA: AGÊNCIA ───────────────────────────────────────────────────
    case STAGES.AGUARDANDO_AGENCIA: {
      const agencia = message.replace(/\D/g, '');
      if (!agencia) {
        await send(conversationId, '❌ Informe apenas o número da agência (sem dígito):');
        return;
      }
      updateConversation(conversationId, { data: { agencia }, stage: STAGES.AGUARDANDO_CONTA });
      await send(conversationId, `✅\n\nQual o número da *conta*? (sem dígito)`);
      break;
    }

    // ─── COLETA: CONTA ─────────────────────────────────────────────────────
    case STAGES.AGUARDANDO_CONTA: {
      const conta = message.replace(/\D/g, '');
      if (!conta) {
        await send(conversationId, '❌ Informe apenas o número da conta (sem dígito):');
        return;
      }
      updateConversation(conversationId, { data: { conta }, stage: STAGES.AGUARDANDO_DIGITO_CONTA });
      await send(conversationId, `✅\n\nQual o *dígito verificador* da conta? (o número após o traço)`);
      break;
    }

    // ─── COLETA: DÍGITO DA CONTA ───────────────────────────────────────────
    case STAGES.AGUARDANDO_DIGITO_CONTA: {
      const digito = message.trim().replace(/\D/g, '') || message.trim().toUpperCase();
      updateConversation(conversationId, { data: { digitoConta: digito }, stage: STAGES.AGUARDANDO_TIPO_CONTA });
      await send(conversationId,
        `✅\n\n*Tipo de conta*?\n\n1️⃣ Conta Corrente\n2️⃣ Conta Poupança`
      );
      break;
    }

    // ─── COLETA: TIPO DE CONTA ─────────────────────────────────────────────
    case STAGES.AGUARDANDO_TIPO_CONTA: {
      const msg = message.trim().toLowerCase();
      let tipoConta = null;
      if (msg === '1' || msg.includes('corrente')) tipoConta = 'CORRENTE';
      if (msg === '2' || msg.includes('poupan')) tipoConta = 'POUPANCA';
      if (!tipoConta) {
        await send(conversationId, `Por favor, responda *1* para Corrente ou *2* para Poupança:`);
        return;
      }
      updateConversation(conversationId, {
        data: { tipoConta },
        stage: STAGES.GERANDO_PROPOSTA,
      });
      await send(conversationId,
        `✅ Dados bancários completos!\n\n⏳ Cadastrando sua proposta, aguarde um momento...`
      );
      await gerarProposta(conversationId);
      break;
    }

    // ─── CONCLUÍDO ─────────────────────────────────────────────────────────
    case STAGES.CONCLUIDO:
      await send(conversationId,
        `✅ Sua proposta já foi processada! Se precisar de mais alguma coisa, é só me chamar. 😊`
      );
      break;

    default:
      console.warn('[Agent] Estágio desconhecido:', stage);
  }
}

// ─── SOMA: CONSULTA DE MARGEM ──────────────────────────────────────────────
async function realizarConsulta(conversationId) {
  const { data } = getConversation(conversationId);
  const primeiroNome = data.nome.split(' ')[0];

  const result = await soma.consultar({
    cpf: data.cpf,
    nome: data.nome,
    celular: data.celular,
    dataNascimento: data.dataNascimento,
  });

  if (!result.ok) {
    await send(conversationId,
      `❌ Não consegui consultar sua margem agora.\n\nMotivo: ${result.error || 'Sistema indisponível'}.\n\nTente novamente em alguns instantes.`
    );
    updateConversation(conversationId, { stage: STAGES.AGUARDANDO_NASCIMENTO });
    return;
  }

  const consulta = result.data;
  const margem = Number(consulta.conMargemDisponivel);

  console.log('[SOMA] Consulta OK:', { conId: consulta.conId, margem, empregador: consulta.conEmpregador });

  if (!margem || margem <= 0) {
    await send(conversationId,
      `😔 *${primeiroNome}*, não encontramos margem disponível no momento.\n\n` +
      `Isso pode ocorrer se você já tem um consignado ativo ou a margem está comprometida.\n\n` +
      `Se achar que é um engano, nossa equipe pode ajudar! 💙`
    );
    updateConversation(conversationId, { stage: STAGES.CONCLUIDO });
    return;
  }

  updateConversation(conversationId, {
    soma: {
      consultaId: consulta.conId,
      margemDisponivel: margem,
      empregador: consulta.conEmpregador,
    },
  });

  const empregadorMsg = consulta.conEmpregador ? `\n💼 *Empregador:* ${consulta.conEmpregador}` : '';
  await send(conversationId,
    `✅ *${primeiroNome}*, encontramos sua margem!${empregadorMsg}\n` +
    `💰 *Margem disponível:* R$ ${margem.toFixed(2)}\n\n` +
    `⏳ Calculando a melhor simulação...`
  );

  await realizarSimulacao(conversationId, { tipoCalculo: 'VALOR_PARCELA', valor: margem });
}

// ─── SOMA: SIMULAÇÃO ───────────────────────────────────────────────────────
async function realizarSimulacao(conversationId, params = {}) {
  const conv = getConversation(conversationId);
  const { consultaId, margemDisponivel } = conv.soma;

  const simParams = {
    consultaId,
    tipoCalculo: params.tipoCalculo || 'VALOR_PARCELA',
    valor: params.valor || margemDisponivel,
    parcelas: params.parcelas || undefined,
  };

  // Ao ajustar prazo, usa a margem como valor da parcela
  if (params.parcelas) {
    simParams.tipoCalculo = 'VALOR_PARCELA';
    simParams.valor = margemDisponivel;
  }

  const result = await soma.simular(simParams);

  if (!result.ok) {
    await send(conversationId,
      `❌ Erro na simulação: ${result.error}\n\nTente novamente ou escolha outro prazo.`
    );
    return;
  }

  const sim = result.data;
  updateConversation(conversationId, {
    simAtual: sim,
    soma: { ...getConversation(conversationId).soma, simulacaoId: sim.simId },
    stage: STAGES.APRESENTANDO_PROPOSTA,
  });

  const primeiraParcelaFmt = sim.simPrimeiraParcela
    ? new Date(sim.simPrimeiraParcela).toLocaleDateString('pt-BR')
    : 'a confirmar';

  await send(conversationId,
    `📊 *Sua simulação de crédito:*\n\n` +
    `💵 *Valor liberado:* R$ ${Number(sim.simValorLiquido).toFixed(2)}\n` +
    `💳 *Parcela:* R$ ${Number(sim.simValorParcela).toFixed(2)}/mês\n` +
    `📅 *Prazo:* ${sim.simPrazo}x\n` +
    `📈 *Taxa mensal:* ${sim.simTaxaMensal}%\n` +
    `📌 *1ª parcela:* ${primeiraParcelaFmt}\n\n` +
    `_Desconto automático em folha — sem burocracia!_ ✨\n\n` +
    `*O que você acha?*\n` +
    `✅ *SIM* — quero contratar!\n` +
    `🔄 Ajustar prazo (ex: "quero em 36x")\n` +
    `❌ Não tenho interesse`
  );
}

// ─── SOMA: GERAR PROPOSTA ──────────────────────────────────────────────────
async function gerarProposta(conversationId) {
  const conv = getConversation(conversationId);
  const { data, soma: somaData, simAtual } = conv;

  // Monta payload do cliente
  const clientePayload = {
    cliente: {
      cliCpf: data.cpf.replace(/\D/g, ''),
      cliNome: data.nome,
      cliNascimento: data.dataNascimento,
      cliNomeMae: data.nomeMae,
      cliProfissao: data.profissao,
      cliNacionalidade: 'BRASILEIRO',
      cliSexo: data.sexo,
      cliEstadoCivil: data.estadoCivil,
      cliPoliticamenteExposta: false,
      cliEmail: data.email,
      cliCelular: data.celular.replace(/\D/g, ''),
    },
    endereco: {
      endCep: data.cep,
      endRua: data.enderecoBase.rua,
      endNumero: data.endNumero,
      endBairro: data.enderecoBase.bairro,
      endComplemento: data.endComplemento || null,
      endCidadeId: data.enderecoBase.cidadeIbge,
      endEstadoId: data.enderecoBase.estadoIbge,
    },
    contaBancaria: {
      conTipoConta: data.tipoConta,
      conBancoId: data.bancoCodigo,
      conConta: data.conta,
      conDigitoConta: data.digitoConta,
      conAgencia: data.agencia,
      conDigitoAgencia: null,
      conTipoPix: 'CPF',
      conChavePix: data.cpf.replace(/\D/g, ''),
    },
  };

  console.log('[SOMA] Salvando cliente...');
  const clienteResult = await soma.salvarCliente(clientePayload);

  if (!clienteResult.ok) {
    await send(conversationId,
      `❌ Erro ao cadastrar dados: ${clienteResult.error}\n\nVerifique os dados e tente novamente.`
    );
    updateConversation(conversationId, { stage: STAGES.AGUARDANDO_EMAIL });
    return;
  }

  const { clienteId, contaBancariaId } = clienteResult.data;
  console.log('[SOMA] Cliente salvo:', { clienteId, contaBancariaId });

  console.log('[SOMA] Criando proposta...');
  const propostaResult = await soma.criarProposta({
    clienteId,
    consultaId: somaData.consultaId,
    simulacaoId: somaData.simulacaoId,
    contaBancariaId,
  });

  if (!propostaResult.ok) {
    await send(conversationId,
      `❌ Erro ao criar proposta: ${propostaResult.error}\n\nNossa equipe foi notificada e entrará em contato em breve!`
    );
    return;
  }

  const proposta = propostaResult.data;
  const link = proposta.proLinkAssinatura;

  console.log('[SOMA] Proposta criada:', { proId: proposta.proId, status: proposta.proStatusNome, link });

  updateConversation(conversationId, {
    soma: { ...somaData, clienteId, contaBancariaId, propostaId: proposta.proId },
    stage: STAGES.CONCLUIDO,
  });

  await send(conversationId,
    `🎉 *Proposta criada com sucesso!*\n\n` +
    `📋 *Proposta:* ${proposta.proId}\n` +
    `💵 *Valor:* R$ ${Number(proposta.proValorLiquido).toFixed(2)}\n` +
    `💳 *Parcela:* ${simAtual.simPrazo}x de R$ ${Number(simAtual.simValorParcela).toFixed(2)}\n\n` +
    `✍️ *Para receber o crédito, assine o contrato abaixo:*\n\n` +
    `🔗 ${link}\n\n` +
    `_Clique no link, confira todos os detalhes e assine digitalmente._\n` +
    `_É rápido, seguro e sem sair de casa!_ 🔐\n\n` +
    `Qualquer dúvida, estou aqui. Obrigada por escolher a Mobicred! 💙`
  );
}

// ─── UTILITÁRIOS ───────────────────────────────────────────────────────────
function validarCpf(cpf) {
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += parseInt(cpf[i]) * (10 - i);
  let resto = (soma * 10) % 11;
  if (resto === 10 || resto === 11) resto = 0;
  if (resto !== parseInt(cpf[9])) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += parseInt(cpf[i]) * (11 - i);
  resto = (soma * 10) % 11;
  if (resto === 10 || resto === 11) resto = 0;
  return resto === parseInt(cpf[10]);
}

function parsarData(texto) {
  const match = texto.match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})/);
  if (!match) return null;
  const [_, d, m, y] = match;
  const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return null;
  return iso;
}

module.exports = { handleWebhook };
