// Identificação pública do projeto no Firebase (não é senha: quem protege os dados são as regras).
// Copie os valores de: Firebase > Configurações do projeto > Seus aplicativos.
export const firebaseConfig = {
  apiKey: "AIzaSyB1qgTB9SQHYJMvb58BgLdU3UJYaeo8Wrc",
  authDomain: "carmel-sem-estoque.firebaseapp.com",
  projectId: "carmel-sem-estoque",
  appId: "1:736074923250:web:687587020b11c71bb0e46b"
};

// Alertas nas etapas "Verificar previsão", "Falar com o cliente" e "Avisar o cliente", em horas de expediente.
// chegada: quantos dias úteis antes da previsão a data fica amarela. Passada a data, fica vermelha.
export const ALERTAS = { amarelo: 2, vermelho: 4, chegada: 1 };

// Só este horário conta para os alertas. Dias: 0 = domingo ... 6 = sábado.
export const EXPEDIENTE = { inicio: '08:00', fim: '17:30', dias: [1, 2, 3, 4, 5] };

// Final do endereço interno e fictício que o Firebase exige. A equipe não vê isto.
export const DOMINIO_INTERNO = "painel-faltas.invalid";
