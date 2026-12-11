/**
 * Dados da empresa impressos no cabeçalho do voucher (PDF).
 * Configure no .env.local; linhas em branco são omitidas.
 */
export const COMPANY = {
  name: process.env.NEXT_PUBLIC_COMPANY_NAME || "TurHost CRM - Turismo e Hospedagem",
  address: process.env.NEXT_PUBLIC_COMPANY_ADDRESS || "",
  /** Ex.: "CNPJ 00.000.000/0001-00 • www.suaempresa.com.br • (00) 00000-0000" */
  contact: process.env.NEXT_PUBLIC_COMPANY_CONTACT || "",
};
