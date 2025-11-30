
import { GoogleGenAI, Type } from "@google/genai";
import { OcrResult, PaymentMethod, Transaction } from "../types";

const getAiClient = () => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    console.warn("API Key not found");
    return null;
  }
  return new GoogleGenAI({ apiKey });
};

export const GeminiService = {
  /**
   * Scans a receipt image and extracts data.
   */
  scanReceipt: async (base64Image: string): Promise<OcrResult | null> => {
    const ai = getAiClient();
    if (!ai) return null;

    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: "image/jpeg", 
                data: base64Image,
              },
            },
            {
              text: "Extract data from this receipt. Look for: Vendor Name, Date, Total Amount. Detect the Payment Method (Cash, Card, UPI). Look for 'UPI Ref', 'Transaction ID', or 'Auth Code' and extract it as paymentReference. If the text mentions 'Capital', 'Investment' or 'Equity', flag it as Capital.",
            },
          ],
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              vendor: { type: Type.STRING },
              date: { type: Type.STRING, description: "YYYY-MM-DD format" },
              total: { type: Type.NUMBER },
              paymentMethod: { type: Type.STRING, enum: ['CASH', 'CARD', 'UPI', 'SPLIT'], description: "Detected payment method" },
              isCapital: { type: Type.BOOLEAN, description: "True if this looks like a capital injection/investment" },
              paymentReference: { type: Type.STRING, description: "Extracted UPI Ref ID or Card Auth Code" }
            },
            required: ["vendor", "total"],
          },
        },
      });

      if (response.text) {
        return JSON.parse(response.text) as OcrResult;
      }
      return null;
    } catch (error) {
      console.error("Gemini OCR Error:", error);
      return null;
    }
  },

  /**
   * Suggests a transaction type and category based on description.
   */
  categorizeTransaction: async (description: string, amount: number): Promise<{ category: string, isExpense: boolean, isCapital: boolean }> => {
    const ai = getAiClient();
    if (!ai) return { category: 'General', isExpense: false, isCapital: false };

    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `Analyze: "${description}" Amount: ${amount}. 
        Classify into:
        1. Capital/Investment (Owner putting money in)
        2. Business Expense (Rent, Stock, Utilities)
        3. Sale/Revenue (Customer buying items)
        
        Return category tag and flags.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: { type: Type.STRING },
              isExpense: { type: Type.BOOLEAN },
              isCapital: { type: Type.BOOLEAN },
            },
          },
        },
      });
       if (response.text) {
        return JSON.parse(response.text);
      }
      return { category: 'General', isExpense: false, isCapital: false };
    } catch (e) {
      return { category: 'General', isExpense: false, isCapital: false };
    }
  },

  /**
   * Suggests a description based on history and current input amount
   */
  suggestDescription: async (amount: number, type: string, recentHistory: Transaction[]): Promise<string | null> => {
    const ai = getAiClient();
    if (!ai) return null;

    // Filter relevant history to send context (last 20)
    const context = recentHistory.slice(0, 20).map(t => `${t.amount}: ${t.description}`).join("\n");

    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `
          Here is a history of transactions (Amount: Description):
          ${context}
          
          The user is entering a new transaction.
          Current Amount: ${amount}
          Current Type: ${type}
          
          Suggest a short, likely description for this transaction based on the patterns above. 
          If no pattern matches, suggest a generic name like "General Sale" or "Office Expense".
          Return ONLY the string.
        `
      });
      return response.text?.trim() || null;
    } catch (e) {
      console.error(e);
      return null;
    }
  }
};
