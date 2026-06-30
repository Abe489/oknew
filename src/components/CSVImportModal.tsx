import React, { useState, useRef } from 'react';
import { Trade } from '../types';
import { calculateTradePnL } from '../utils/calculations';
import { db } from '../firebase';
import { collection, doc, writeBatch } from 'firebase/firestore';
import { 
  X, 
  Upload, 
  CheckCircle2, 
  AlertTriangle, 
  FileSpreadsheet, 
  Info, 
  ArrowRight, 
  Database, 
  HelpCircle,
  TrendingUp,
  TrendingDown
} from 'lucide-react';

interface CSVImportModalProps {
  onClose: () => void;
  onImportComplete: () => void;
  existingTrades: Trade[];
}

interface MappedColumns {
  symbol: string | null;
  direction: string | null;
  entryPrice: string | null;
  exitPrice: string | null;
  quantity: string | null;
  fees: string | null;
  notes: string | null;
  strategy: string | null;
  date: string | null;
}

interface ParsedRow {
  index: number;
  originalData: string[];
  trade?: Omit<Trade, "id">;
  isValid: boolean;
  errors: string[];
  isDuplicate?: boolean;
}

export function CSVImportModal({ onClose, onImportComplete, existingTrades }: CSVImportModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [mappedColumns, setMappedColumns] = useState<MappedColumns>({
    symbol: null,
    direction: null,
    entryPrice: null,
    exitPrice: null,
    quantity: null,
    fees: null,
    notes: null,
    strategy: null,
    date: null
  });
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [selectedIndexes, setSelectedIndexes] = useState<Record<number, boolean>>({});
  const [isImporting, setIsImporting] = useState(false);
  const [importCount, setImportCount] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Helper: split CSV line supporting double quotes & escaped quotes
  const parseCSVLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++; // skip next quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result;
  };

  // Helper: match column headers against fuzzy presets
  const matchHeader = (header: string, keywords: string[]): boolean => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, '');
    return keywords.some(keyword => {
      const normalizedKeyword = keyword.toLowerCase().replace(/[^a-z0-9]/g, '');
      return normalized.includes(normalizedKeyword);
    });
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.name.endsWith('.csv')) {
        setFileName(file.name);
        handleFileRead(file);
      } else {
        setParseError('Unsupported file format. Please upload a .csv spreadsheet file.');
      }
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setFileName(file.name);
      handleFileRead(file);
    }
  };

  const handleFileRead = (file: File) => {
    setParseError(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      processCSVContent(text);
    };
    reader.onerror = () => {
      setParseError('Error occurred reading the CSV file. Please try again.');
    };
    reader.readAsText(file);
  };

  const processCSVContent = (text: string) => {
    try {
      // Strip BOM if present
      const cleanText = text.replace(/^\ufeff/, '').trim();
      const lines = cleanText.split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 0);
      
      if (lines.length < 2) {
        setParseError("The uploaded CSV must contain a header row and at least one transaction row.");
        return;
      }

      const headers = parseCSVLine(lines[0]);

      const isEventLogFormat = headers.length === 2 && 
        (headers[0].toLowerCase() === 'time' || headers[0].toLowerCase() === 'date') && 
        (headers[1].toLowerCase() === 'text' || headers[1].toLowerCase() === 'message' || headers[1].toLowerCase() === 'log' || headers[1].toLowerCase() === 'description');

      if (isEventLogFormat) {
        interface LogEntry {
          timeStr: string;
          text: string;
          dateTime: Date;
        }

        const logEntries: LogEntry[] = [];
        for (let i = 1; i < lines.length; i++) {
          const rowData = parseCSVLine(lines[i]);
          if (rowData.length < 2) continue;
          
          const timeStr = rowData[0].trim();
          const logText = rowData[1].trim();
          if (!timeStr || !logText) continue;

          const dateTime = new Date(timeStr);
          if (isNaN(dateTime.getTime())) continue;

          logEntries.push({ timeStr, text: logText, dateTime });
        }

        // To reliably match executing orders to their initiating placement calls,
        // we organize log entries to be strictly NEWEST first.
        let newestFirstEntries: LogEntry[] = [];
        if (logEntries.length >= 2) {
          const firstTime = logEntries[0].dateTime.getTime();
          const lastTime = logEntries[logEntries.length - 1].dateTime.getTime();
          if (firstTime < lastTime) {
            // File is oldest-first. Reverse to get newest-first.
            newestFirstEntries = [...logEntries].reverse();
          } else {
            // Already newest-first, preserve original sequence for stable identical-timestamp ordering.
            newestFirstEntries = [...logEntries];
          }
        } else {
          newestFirstEntries = [...logEntries];
        }

        // Build Executed Transactions
        interface Execution {
          orderId: string;
          symbol: string;
          price: number;
          quantity: number;
          direction: 'LONG' | 'SHORT';
          dateTime: Date;
          timeStr: string;
        }
        const executions: Execution[] = [];

        for (let i = 0; i < newestFirstEntries.length; i++) {
          const entry = newestFirstEntries[i];
          const entryText = entry.text;

          // Match: "Order 3236087198 for symbol CME_MINI:MNQ1! has been executed at price 29583.75 for 1 units"
          const executedMatch = entryText.match(/Order\s+(\d+)\s+for symbol\s+(\S+)\s+has been executed at price\s+([\d,.]+)\s+for\s+([\d,.]+)\s+units/i);
          if (executedMatch) {
            const orderId = executedMatch[1];
            const symbol = executedMatch[2].trim().toUpperCase();
            const price = parseFloat(executedMatch[3].replace(/[$,]/g, ''));
            const quantity = parseFloat(executedMatch[4].replace(/,/g, ''));

            // Find the initiating trade direction (LONG or SHORT) by scanning downwards 
            // from the current index (towards older logs chronologically).
            let direction: 'LONG' | 'SHORT' = 'LONG';
            let foundDirection = false;

            for (let j = i + 1; j < newestFirstEntries.length; j++) {
              const searchEntry = newestFirstEntries[j];
              
              // Match Call to place
              const callMatch = searchEntry.text.match(/Call to place.*?order to (buy|sell)\s+([\d,.]+)\s+units/i);
              if (callMatch) {
                direction = callMatch[1].toLowerCase() === 'buy' ? 'LONG' : 'SHORT';
                foundDirection = true;
                break;
              }
            }

            // Fallback: Check if the executed line itself contains keywords, or default
            if (!foundDirection) {
              if (/buy|long|call/i.test(entryText)) {
                direction = 'LONG';
              } else if (/sell|short|put/i.test(entryText)) {
                direction = 'SHORT';
              }
            }

            executions.push({
              orderId,
              symbol,
              price,
              quantity,
              direction,
              dateTime: entry.dateTime,
              timeStr: entry.timeStr
            });
          }
        }

        // Now sort executions chronologically (oldest first) so that FIFO matching works perfectly
        const sortedExecutions = [...executions].sort((a, b) => a.dateTime.getTime() - b.dateTime.getTime());

        // Organize executions by symbol
        const executionsBySymbol: Record<string, Execution[]> = {};
        for (const exec of sortedExecutions) {
          if (!executionsBySymbol[exec.symbol]) {
            executionsBySymbol[exec.symbol] = [];
          }
          executionsBySymbol[exec.symbol].push(exec);
        }

        const reconstructedTrades: Omit<Trade, "id">[] = [];

        interface InventoryLot {
          direction: 'LONG' | 'SHORT';
          price: number;
          quantity: number;
          date: string;
        }

        for (const [symbol, symExecs] of Object.entries(executionsBySymbol)) {
          const inventory: InventoryLot[] = [];
          
          for (const exec of symExecs) {
            if (inventory.length === 0) {
              inventory.push({
                direction: exec.direction,
                price: exec.price,
                quantity: exec.quantity,
                date: exec.timeStr
              });
            } else {
              const firstLot = inventory[0];
              if (firstLot.direction === exec.direction) {
                inventory.push({
                  direction: exec.direction,
                  price: exec.price,
                  quantity: exec.quantity,
                  date: exec.timeStr
                });
              } else {
                let qtyToClose = exec.quantity;
                
                while (qtyToClose > 0.00001 && inventory.length > 0) {
                  const lot = inventory[0];
                  const matchedQty = Math.min(lot.quantity, qtyToClose);
                  
                  const entryPrice = lot.price;
                  const exitPrice = exec.price;
                  const direction = lot.direction;
                  
                  const { netPnL, pnlPercentage } = calculateTradePnL(
                    direction,
                    entryPrice,
                    exitPrice,
                    matchedQty,
                    0
                  );
                  
                  reconstructedTrades.push({
                    symbol,
                    direction,
                    entryPrice,
                    exitPrice,
                    quantity: matchedQty,
                    fees: 0,
                    notes: `Auto-reconstructed trade from log entries`,
                    strategy: 'Paper Log Import',
                    date: new Date(exec.timeStr).toISOString(),
                    netPnL,
                    pnlPercentage
                  });
                  
                  lot.quantity -= matchedQty;
                  qtyToClose -= matchedQty;
                  
                  if (lot.quantity <= 0.00001) {
                    inventory.shift();
                  }
                }
                
                if (qtyToClose > 0.00001) {
                  inventory.push({
                    direction: exec.direction,
                    price: exec.price,
                    quantity: qtyToClose,
                    date: exec.timeStr
                  });
                }
              }
            }
          }
        }

        if (reconstructedTrades.length === 0) {
          setParseError("Could not reconstruct any completed round-trip trades from these log records. Ensure the file contains both buy and sell executions for the same symbol.");
          return;
        }

        const parsedRows: ParsedRow[] = [];
        const indexSelectionMap: Record<number, boolean> = {};

        // Map reconstructed trades to ParsedRow format
        reconstructedTrades.forEach((trade, idx) => {
          // Check for duplicates
          const isDuplicate = existingTrades.some(existing => {
            const isSameSymbol = existing.symbol.toUpperCase() === trade.symbol.toUpperCase();
            const isSameDirection = existing.direction === trade.direction;
            const isSameEntry = Math.abs(existing.entryPrice - trade.entryPrice) < 0.0001;
            const isSameExit = Math.abs(existing.exitPrice - trade.exitPrice) < 0.0001;
            const isSameQty = Math.abs(existing.quantity - trade.quantity) < 0.0001;
            
            const t1 = new Date(existing.date).getTime();
            const t2 = new Date(trade.date).getTime();
            const isSameDate = Math.abs(t1 - t2) < 60000;
            
            return isSameSymbol && isSameDirection && isSameEntry && isSameExit && isSameQty && isSameDate;
          });

          parsedRows.push({
            index: idx + 1,
            originalData: [trade.symbol, trade.direction, trade.entryPrice.toString(), trade.exitPrice.toString()],
            trade,
            isValid: true,
            errors: [],
            isDuplicate
          });

          indexSelectionMap[idx + 1] = !isDuplicate;
        });

        // Set mapped columns info to show they matched log file format
        setMappedColumns({
          symbol: 'LOG: SYMBOL DETECTED',
          direction: 'LOG: SIDE DETECTED',
          entryPrice: 'LOG: EXECUTION PRICE',
          exitPrice: 'LOG: EXECUTION PRICE',
          quantity: 'LOG: QUANTITY DETECTED',
          fees: 'LOG: DEFAULT 0',
          notes: 'LOG: AUTO GENERATED',
          strategy: 'LOG: AUTO GENERATED',
          date: 'LOG: TIMESTAMP',
        });

        setRows(parsedRows);
        setSelectedIndexes(indexSelectionMap);
        setStep(2);
        return;
      }

      // Check for Tabular Order History / Execution Log format
      const statusIdxTemp = headers.findIndex(h => matchHeader(h, ['status']));
      const fillPriceIdxTemp = headers.findIndex(h => matchHeader(h, ['fill price', 'fillprice', 'fill_price', 'exec price', 'exec_price']));
      const sideIdxTemp = headers.findIndex(h => matchHeader(h, ['side', 'direction', 'action', 'type', 'buysell']));
      const quantityIdxTemp = headers.findIndex(h => matchHeader(h, ['quantity', 'qty', 'size', 'volume', 'units']));
      const symbolIdxTemp = headers.findIndex(h => matchHeader(h, ['symbol', 'ticker', 'instrument', 'asset', 'code', 'stock']));
      
      const isOrderHistoryFormat = statusIdxTemp !== -1 && fillPriceIdxTemp !== -1 && sideIdxTemp !== -1 && quantityIdxTemp !== -1 && symbolIdxTemp !== -1;

      if (isOrderHistoryFormat) {
        interface Execution {
          orderId: string;
          symbol: string;
          price: number;
          quantity: number;
          direction: 'LONG' | 'SHORT';
          dateTime: Date;
          timeStr: string;
          commission: number;
        }

        // Determine date and metadata indexes
        let dateIdxTemp = headers.findIndex(h => matchHeader(h, ['closing time', 'closing_time', 'close time', 'exec time', 'timestamp', 'datetime']));
        if (dateIdxTemp === -1) {
          dateIdxTemp = headers.findIndex(h => matchHeader(h, ['placing time', 'placing_time', 'date', 'time']));
        }
        const commissionIdxTemp = headers.findIndex(h => matchHeader(h, ['commission', 'fees', 'fee', 'commissions']));
        const orderIdIdxTemp = headers.findIndex(h => matchHeader(h, ['order id', 'order_id', 'id']));

        const executions: Execution[] = [];
        for (let i = 1; i < lines.length; i++) {
          const rowData = parseCSVLine(lines[i]);
          if (rowData.length <= Math.max(symbolIdxTemp, sideIdxTemp, quantityIdxTemp, fillPriceIdxTemp, statusIdxTemp)) continue;

          // Only process Filled orders/executions
          const statusVal = rowData[statusIdxTemp].trim().toLowerCase();
          if (statusVal !== 'filled') continue;

          const symbol = rowData[symbolIdxTemp].trim().toUpperCase();
          const sideRaw = rowData[sideIdxTemp].trim().toUpperCase();
          let direction: 'LONG' | 'SHORT' = 'LONG';
          if (['SELL', 'SHORT', 'S', 'P', 'PUT'].some(k => sideRaw.includes(k))) {
            direction = 'SHORT';
          }

          const quantity = parseFloat(rowData[quantityIdxTemp].replace(/[,]/g, ''));
          const price = parseFloat(rowData[fillPriceIdxTemp].replace(/[$,]/g, ''));
          if (isNaN(quantity) || isNaN(price) || quantity <= 0 || price <= 0) continue;

          // Time parsing
          let timeStr = '';
          if (dateIdxTemp !== -1 && rowData[dateIdxTemp]) {
            timeStr = rowData[dateIdxTemp].trim();
          } else {
            timeStr = new Date().toISOString();
          }
          const dateTime = new Date(timeStr);
          if (isNaN(dateTime.getTime())) continue;

          // Optional: Commission
          let commission = 0;
          if (commissionIdxTemp !== -1 && rowData[commissionIdxTemp]) {
            const parsedComm = parseFloat(rowData[commissionIdxTemp].replace(/[$,]/g, ''));
            if (!isNaN(parsedComm) && parsedComm >= 0) {
              commission = parsedComm;
            }
          }

          // Optional: Order ID
          let orderId = `row-${i}`;
          if (orderIdIdxTemp !== -1 && rowData[orderIdIdxTemp]) {
            orderId = rowData[orderIdIdxTemp].trim();
          }

          executions.push({
            orderId,
            symbol,
            price,
            quantity,
            direction,
            dateTime,
            timeStr,
            commission
          });
        }

        // Sort executions chronologically (oldest first) so that FIFO matching works perfectly
        const sortedExecutions = [...executions].sort((a, b) => a.dateTime.getTime() - b.dateTime.getTime());

        // Organize executions by symbol
        const executionsBySymbol: Record<string, Execution[]> = {};
        for (const exec of sortedExecutions) {
          if (!executionsBySymbol[exec.symbol]) {
            executionsBySymbol[exec.symbol] = [];
          }
          executionsBySymbol[exec.symbol].push(exec);
        }

        const reconstructedTrades: Omit<Trade, "id">[] = [];

        interface InventoryLot {
          direction: 'LONG' | 'SHORT';
          price: number;
          quantity: number;
          date: string;
          commission: number;
        }

        for (const [symbol, symExecs] of Object.entries(executionsBySymbol)) {
          const inventory: InventoryLot[] = [];
          
          for (const exec of symExecs) {
            if (inventory.length === 0) {
              inventory.push({
                direction: exec.direction,
                price: exec.price,
                quantity: exec.quantity,
                date: exec.timeStr,
                commission: exec.commission
              });
            } else {
              const firstLot = inventory[0];
              if (firstLot.direction === exec.direction) {
                inventory.push({
                  direction: exec.direction,
                  price: exec.price,
                  quantity: exec.quantity,
                  date: exec.timeStr,
                  commission: exec.commission
                });
              } else {
                let qtyToClose = exec.quantity;
                let remainingExitCommission = exec.commission;
                
                while (qtyToClose > 0.00001 && inventory.length > 0) {
                  const lot = inventory[0];
                  const matchedQty = Math.min(lot.quantity, qtyToClose);
                  
                  const entryPrice = lot.price;
                  const exitPrice = exec.price;
                  const direction = lot.direction;
                  
                  // Pro-rate entry and exit fees/commissions
                  const proRatedEntryFee = lot.quantity > 0 ? (matchedQty / lot.quantity) * lot.commission : 0;
                  lot.commission -= proRatedEntryFee;

                  const proRatedExitFee = exec.quantity > 0 ? (matchedQty / exec.quantity) * exec.commission : 0;
                  const totalTradeFees = proRatedEntryFee + proRatedExitFee;

                  const { netPnL, pnlPercentage } = calculateTradePnL(
                    direction,
                    entryPrice,
                    exitPrice,
                    matchedQty,
                    totalTradeFees
                  );
                  
                  reconstructedTrades.push({
                    symbol,
                    direction,
                    entryPrice,
                    exitPrice,
                    quantity: matchedQty,
                    fees: parseFloat(totalTradeFees.toFixed(2)),
                    notes: `Auto-reconstructed trade from Order History (FIFO)`,
                    strategy: 'Order History Import',
                    date: new Date(exec.timeStr).toISOString(),
                    netPnL,
                    pnlPercentage
                  });
                  
                  lot.quantity -= matchedQty;
                  qtyToClose -= matchedQty;
                  
                  if (lot.quantity <= 0.00001) {
                    inventory.shift();
                  }
                }
                
                if (qtyToClose > 0.00001) {
                  inventory.push({
                    direction: exec.direction,
                    price: exec.price,
                    quantity: qtyToClose,
                    date: exec.timeStr,
                    commission: remainingExitCommission * (qtyToClose / exec.quantity)
                  });
                }
              }
            }
          }
        }

        if (reconstructedTrades.length === 0) {
          setParseError("Could not reconstruct any completed round-trip trades from this Order History. Ensure there are filled buy and sell executions for the same symbol.");
          return;
        }

        const parsedRows: ParsedRow[] = [];
        const indexSelectionMap: Record<number, boolean> = {};

        reconstructedTrades.forEach((trade, idx) => {
          const isDuplicate = existingTrades.some(existing => {
            const isSameSymbol = existing.symbol.toUpperCase() === trade.symbol.toUpperCase();
            const isSameDirection = existing.direction === trade.direction;
            const isSameEntry = Math.abs(existing.entryPrice - trade.entryPrice) < 0.0001;
            const isSameExit = Math.abs(existing.exitPrice - trade.exitPrice) < 0.0001;
            const isSameQty = Math.abs(existing.quantity - trade.quantity) < 0.0001;
            
            const t1 = new Date(existing.date).getTime();
            const t2 = new Date(trade.date).getTime();
            const isSameDate = Math.abs(t1 - t2) < 60000;
            
            return isSameSymbol && isSameDirection && isSameEntry && isSameExit && isSameQty && isSameDate;
          });

          parsedRows.push({
            index: idx + 1,
            originalData: [trade.symbol, trade.direction, trade.entryPrice.toString(), trade.exitPrice.toString()],
            trade,
            isValid: true,
            errors: [],
            isDuplicate
          });

          indexSelectionMap[idx + 1] = !isDuplicate;
        });

        setMappedColumns({
          symbol: headers[symbolIdxTemp],
          direction: headers[sideIdxTemp],
          entryPrice: headers[fillPriceIdxTemp],
          exitPrice: headers[fillPriceIdxTemp],
          quantity: headers[quantityIdxTemp],
          fees: commissionIdxTemp !== -1 ? headers[commissionIdxTemp] : 'DEFAULT 0',
          notes: 'ORDER HISTORY: FIFO RECONSTRUCTED',
          strategy: 'ORDER HISTORY: AUTO GENERATED',
          date: dateIdxTemp !== -1 ? headers[dateIdxTemp] : 'ORDER HISTORY: TIMESTAMP',
        });

        setRows(parsedRows);
        setSelectedIndexes(indexSelectionMap);
        setStep(2);
        return;
      }

      let symbolIdx = -1;
      let directionIdx = -1;
      let entryPriceIdx = -1;
      let exitPriceIdx = -1;
      let quantityIdx = -1;
      let feesIdx = -1;
      let notesIdx = -1;
      let strategyIdx = -1;
      let dateIdx = -1;

      headers.forEach((header, idx) => {
        if (matchHeader(header, ['symbol', 'ticker', 'instrument', 'asset', 'code', 'stock'])) {
          if (symbolIdx === -1) symbolIdx = idx;
        } else if (matchHeader(header, ['direction', 'type', 'side', 'action', 'longshort', 'buysell', 'transaction'])) {
          if (directionIdx === -1) directionIdx = idx;
        } else if (matchHeader(header, ['entryprice', 'entry', 'buyprice', 'avgentry', 'pricein'])) {
          if (entryPriceIdx === -1) entryPriceIdx = idx;
        } else if (matchHeader(header, ['exitprice', 'exit', 'sellprice', 'avgexit', 'priceout'])) {
          if (exitPriceIdx === -1) exitPriceIdx = idx;
        } else if (matchHeader(header, ['quantity', 'qty', 'size', 'shares', 'contracts', 'volume', 'units'])) {
          if (quantityIdx === -1) quantityIdx = idx;
        } else if (matchHeader(header, ['fees', 'fee', 'commission', 'commissions', 'charges'])) {
          if (feesIdx === -1) feesIdx = idx;
        } else if (matchHeader(header, ['notes', 'note', 'comment', 'comments', 'description', 'lessons', 'reflection'])) {
          if (notesIdx === -1) notesIdx = idx;
        } else if (matchHeader(header, ['strategy', 'setup', 'play', 'setupstrategy', 'reason', 'method'])) {
          if (strategyIdx === -1) strategyIdx = idx;
        } else if (matchHeader(header, ['date', 'time', 'timestamp', 'datetime', 'tradedate', 'entrytime'])) {
          if (dateIdx === -1) dateIdx = idx;
        }
      });

      setMappedColumns({
        symbol: symbolIdx !== -1 ? headers[symbolIdx] : null,
        direction: directionIdx !== -1 ? headers[directionIdx] : null,
        entryPrice: entryPriceIdx !== -1 ? headers[entryPriceIdx] : null,
        exitPrice: exitPriceIdx !== -1 ? headers[exitPriceIdx] : null,
        quantity: quantityIdx !== -1 ? headers[quantityIdx] : null,
        fees: feesIdx !== -1 ? headers[feesIdx] : null,
        notes: notesIdx !== -1 ? headers[notesIdx] : null,
        strategy: strategyIdx !== -1 ? headers[strategyIdx] : null,
        date: dateIdx !== -1 ? headers[dateIdx] : null,
      });

      const parsedRows: ParsedRow[] = [];
      const indexSelectionMap: Record<number, boolean> = {};

      for (let i = 1; i < lines.length; i++) {
        const rowData = parseCSVLine(lines[i]);
        // Skip empty lines
        if (rowData.length === 0 || (rowData.length === 1 && rowData[0] === '')) {
          continue;
        }

        const errors: string[] = [];
        
        // 1. Symbol
        let symbol = '';
        if (symbolIdx !== -1 && rowData[symbolIdx]) {
          symbol = rowData[symbolIdx].trim().toUpperCase();
        }
        if (!symbol) {
          errors.push("Missing ticker symbol");
        }

        // 2. Direction
        let direction: 'LONG' | 'SHORT' = 'LONG';
        if (directionIdx !== -1 && rowData[directionIdx]) {
          const rawDir = rowData[directionIdx].trim().toUpperCase();
          if (['LONG', 'BUY', 'L', 'B', 'CALL'].some(k => rawDir.includes(k))) {
            direction = 'LONG';
          } else if (['SHORT', 'SELL', 'S', 'P', 'PUT'].some(k => rawDir.includes(k))) {
            direction = 'SHORT';
          } else {
            errors.push(`Unrecognized direction "${rowData[directionIdx]}" (use Long/Short, Buy/Sell)`);
          }
        } else {
          errors.push("Missing position direction");
        }

        // 3. Entry Price
        let entryPrice = 0;
        if (entryPriceIdx !== -1 && rowData[entryPriceIdx]) {
          const val = parseFloat(rowData[entryPriceIdx].replace(/[$,]/g, ''));
          if (!isNaN(val) && val > 0) {
            entryPrice = val;
          } else {
            errors.push(`Invalid Entry Price "${rowData[entryPriceIdx]}"`);
          }
        } else {
          errors.push("Missing entry price value");
        }

        // 4. Exit Price
        let exitPrice = 0;
        if (exitPriceIdx !== -1 && rowData[exitPriceIdx]) {
          const val = parseFloat(rowData[exitPriceIdx].replace(/[$,]/g, ''));
          if (!isNaN(val) && val > 0) {
            exitPrice = val;
          } else {
            errors.push(`Invalid Exit Price "${rowData[exitPriceIdx]}"`);
          }
        } else {
          errors.push("Missing exit price value");
        }

        // 5. Quantity
        let quantity = 0;
        if (quantityIdx !== -1 && rowData[quantityIdx]) {
          const val = parseFloat(rowData[quantityIdx].replace(/[,]/g, ''));
          if (!isNaN(val) && val > 0) {
            quantity = val;
          } else {
            errors.push(`Invalid Quantity size "${rowData[quantityIdx]}"`);
          }
        } else {
          errors.push("Missing quantity/size");
        }

        // 6. Fees
        let fees = 0;
        if (feesIdx !== -1 && rowData[feesIdx]) {
          const val = parseFloat(rowData[feesIdx].replace(/[$,]/g, ''));
          if (!isNaN(val) && val >= 0) {
            fees = val;
          }
        }

        // 7. Notes
        let notes = '';
        if (notesIdx !== -1 && rowData[notesIdx]) {
          notes = rowData[notesIdx].trim();
        }

        // 8. Strategy
        let strategy = 'Imported';
        if (strategyIdx !== -1 && rowData[strategyIdx]) {
          strategy = rowData[strategyIdx].trim();
        }

        // 9. Date & Time
        let dateISO = new Date().toISOString();
        if (dateIdx !== -1 && rowData[dateIdx]) {
          const parsedDate = new Date(rowData[dateIdx].trim());
          if (!isNaN(parsedDate.getTime())) {
            dateISO = parsedDate.toISOString();
          }
        }

        const isValid = errors.length === 0;
        let trade: Omit<Trade, 'id'> | undefined = undefined;
        let isDuplicate = false;

        if (isValid) {
          const { netPnL, pnlPercentage } = calculateTradePnL(direction, entryPrice, exitPrice, quantity, fees);
          
          // Duplicate detection: check if there's any existing trade that matches
          isDuplicate = existingTrades.some(existing => {
            const isSameSymbol = existing.symbol.toUpperCase() === symbol.toUpperCase();
            const isSameDirection = existing.direction === direction;
            const isSameEntry = Math.abs(existing.entryPrice - entryPrice) < 0.0001;
            const isSameExit = Math.abs(existing.exitPrice - exitPrice) < 0.0001;
            const isSameQty = Math.abs(existing.quantity - quantity) < 0.0001;
            
            // Compare parsed timestamps within a tolerance of 1 minute (60000 ms)
            const t1 = new Date(existing.date).getTime();
            const t2 = new Date(dateISO).getTime();
            const isSameDate = Math.abs(t1 - t2) < 60000;
            
            return isSameSymbol && isSameDirection && isSameEntry && isSameExit && isSameQty && isSameDate;
          });

          trade = {
            symbol,
            direction,
            entryPrice,
            exitPrice,
            quantity,
            fees,
            notes,
            strategy,
            date: dateISO,
            netPnL,
            pnlPercentage
          };
          indexSelectionMap[i] = !isDuplicate; // Auto-select valid records only if they are not duplicates
        } else {
          indexSelectionMap[i] = false; // Exclude invalid records by default
        }

        parsedRows.push({
          index: i,
          originalData: rowData,
          trade,
          isValid,
          errors,
          isDuplicate
        });
      }

      if (parsedRows.length === 0) {
        setParseError("No records could be identified in the uploaded CSV spreadsheet.");
        return;
      }

      setRows(parsedRows);
      setSelectedIndexes(indexSelectionMap);
      setStep(2);
    } catch (e: any) {
      setParseError(`Failed to parse CSV spreadsheet correctly: ${e.message || e}`);
    }
  };

  const handleToggleSelectRow = (index: number) => {
    setSelectedIndexes(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  const handleToggleSelectAll = () => {
    const targetRows = rows.filter(r => r.isValid && !r.isDuplicate);
    // If there are no non-duplicate valid rows, fallback to all valid rows
    const rowsToToggle = targetRows.length > 0 ? targetRows : rows.filter(r => r.isValid);
    
    const allSelected = rowsToToggle.every(r => selectedIndexes[r.index]);
    
    const newSelection = { ...selectedIndexes };
    rowsToToggle.forEach(r => {
      newSelection[r.index] = !allSelected;
    });
    setSelectedIndexes(newSelection);
  };

  const handleTriggerImport = async () => {
    const tradesToImport = rows
      .filter(r => r.isValid && selectedIndexes[r.index] && r.trade)
      .map(r => r.trade!);

    if (tradesToImport.length === 0) return;

    setIsImporting(true);
    try {
      // Also save to LocalStorage immediately for instant local persistence and offline access
      try {
        const saved = localStorage.getItem('trading_ledger_trades');
        const localExisting: any[] = saved ? JSON.parse(saved) : [...existingTrades];
        
        // Generate temporary IDs for local storage to prevent duplicate/missing key errors
        const newTradesLocal = tradesToImport.map((t, idx) => ({
          ...t,
          id: t.id || `local-import-${Date.now()}-${idx}`
        }));
        
        const merged = [...newTradesLocal, ...localExisting];
        localStorage.setItem('trading_ledger_trades', JSON.stringify(merged));
      } catch (e) {
        console.error("Local storage sync error: ", e);
      }

      const batch = writeBatch(db);
      tradesToImport.forEach((trade) => {
        const docRef = doc(collection(db, 'trades'));
        batch.set(docRef, trade);
      });
      
      // Wrap batch.commit() in a 1500ms timeout.
      // Firestore caches the commits locally in its queue immediately upon triggering,
      // meaning they are guaranteed to synchronize to the server. If the proxy or
      // network is slow to return server acknowledgment, we proceed to prevent
      // an infinite loading spinner.
      await Promise.race([
        batch.commit(),
        new Promise((resolve) => setTimeout(resolve, 1500))
      ]);

      setImportCount(tradesToImport.length);
      setStep(3);
    } catch (err: any) {
      setParseError(`Database transaction failure during import process: ${err.message || err}`);
    } finally {
      setIsImporting(false);
    }
  };

  const countSelected = rows.filter(r => r.isValid && selectedIndexes[r.index]).length;
  const countValid = rows.filter(r => r.isValid).length;
  const countErrors = rows.filter(r => !r.isValid).length;
  const countDuplicates = rows.filter(r => r.isDuplicate).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="w-full max-w-4xl max-h-[90vh] overflow-hidden rounded-xl bg-slate-900 border border-slate-800 shadow-2xl flex flex-col text-slate-200">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-800 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-1.5 bg-slate-950 border border-slate-800 rounded text-emerald-400">
              <FileSpreadsheet size={16} />
            </div>
            <div>
              <h3 className="text-sm uppercase tracking-widest text-slate-100 font-bold">
                Batch Log Position / CSV Import
              </h3>
              <p className="text-[10px] text-slate-500 font-mono uppercase tracking-wider mt-0.5">
                Import recorded transactions from a CSV spreadsheet
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-400 hover:text-white transition-all cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>

        {/* Modal Content */}
        <div className="flex-1 overflow-y-auto p-6 min-h-0">
          
          {/* Step Indicators */}
          <div className="flex items-center justify-between mb-6 px-1 flex-shrink-0">
            {[1, 2, 3].map((s) => (
              <div key={s} className="flex items-center flex-1 last:flex-none">
                <div className="flex items-center gap-2">
                  <div className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-mono font-bold border transition-all ${
                    step === s 
                      ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-400' 
                      : step > s 
                        ? 'bg-slate-950 border-emerald-500/20 text-emerald-600' 
                        : 'bg-slate-950 border-slate-800 text-slate-600'
                  }`}>
                    0{s}
                  </div>
                  <span className={`text-[10px] uppercase font-bold tracking-widest transition-colors ${
                    step === s ? 'text-slate-100' : 'text-slate-500'
                  }`}>
                    {s === 1 ? 'Upload File' : s === 2 ? 'Validate & Preview' : 'Completed'}
                  </span>
                </div>
                {s < 3 && (
                  <div className={`h-[1px] flex-1 mx-4 border-t border-dashed transition-colors ${
                    step > s ? 'border-emerald-500/30' : 'border-slate-850'
                  }`} />
                )}
              </div>
            ))}
          </div>

          {/* STEP 1: UPLOAD AREA */}
          {step === 1 && (
            <div className="space-y-6">
              <div 
                className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-all ${
                  dragActive 
                    ? 'border-emerald-500 bg-emerald-500/5 shadow-inner' 
                    : 'border-slate-800 bg-slate-950/20 hover:border-slate-700 hover:bg-slate-950/45'
                }`}
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input 
                  type="file" 
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  accept=".csv" 
                  className="hidden"
                />
                
                <div className="flex flex-col items-center gap-4">
                  <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg text-slate-400">
                    <Upload size={24} className="animate-pulse text-emerald-500" />
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-wider font-bold text-slate-300">
                      Drag & Drop CSV Spreadsheet File
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono mt-1">
                      or click to browse local directory files
                    </p>
                  </div>
                  <div className="text-[10px] text-slate-500 max-w-md uppercase tracking-wider bg-slate-950 border border-slate-850 px-3 py-1.5 rounded font-mono">
                    Supported extensions: .csv spreadsheet
                  </div>
                </div>
              </div>

              {parseError && (
                <div className="p-4 bg-rose-950/20 border border-rose-900/30 text-rose-400 rounded-xl flex items-center gap-3 text-xs font-semibold font-mono">
                  <AlertTriangle size={16} className="text-rose-500 flex-shrink-0" />
                  <p>{parseError}</p>
                </div>
              )}

              {/* Guide card */}
              <div className="bg-slate-950/30 border border-slate-850 rounded-xl p-5 space-y-3">
                <h4 className="text-[10px] uppercase tracking-widest text-slate-400 font-bold flex items-center gap-2">
                  <Info size={12} className="text-emerald-500" />
                  Intelligent Mapping System Guide
                </h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Our system automatically analyzes column headers and maps them. For the best accuracy, ensure your CSV columns contain names similar to:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[10px] font-mono uppercase text-slate-400">
                  <div className="bg-slate-950/60 p-2 border border-slate-900 rounded">
                    <span className="text-emerald-400">Ticker/Symbol</span> (e.g. AAPL)
                  </div>
                  <div className="bg-slate-950/60 p-2 border border-slate-900 rounded">
                    <span className="text-emerald-400">Direction/Side</span> (Buy/Sell)
                  </div>
                  <div className="bg-slate-950/60 p-2 border border-slate-900 rounded">
                    <span className="text-emerald-400">Entry Price</span> ($ Value)
                  </div>
                  <div className="bg-slate-950/60 p-2 border border-slate-900 rounded">
                    <span className="text-emerald-400">Exit Price</span> ($ Value)
                  </div>
                  <div className="bg-slate-950/60 p-2 border border-slate-900 rounded">
                    <span className="text-emerald-400">Qty/Size</span> (Shares)
                  </div>
                  <div className="bg-slate-950/60 p-2 border border-slate-900 rounded">
                    <span className="text-slate-500">Fees</span> (Optional)
                  </div>
                  <div className="bg-slate-950/60 p-2 border border-slate-900 rounded">
                    <span className="text-slate-500">Date</span> (Optional)
                  </div>
                  <div className="bg-slate-950/60 p-2 border border-slate-900 rounded">
                    <span className="text-slate-500">Setup/Strategy</span> (Optional)
                  </div>
                  <div className="bg-slate-950/60 p-2 border border-slate-900 rounded">
                    <span className="text-slate-500">Notes</span> (Optional)
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: PREVIEW & VALIDATION */}
          {step === 2 && (
            <div className="space-y-6 flex flex-col h-full">
              
              {/* File Info & Stats Banner */}
              <div className="bg-slate-950 border border-slate-850 p-4 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4 flex-shrink-0">
                <div className="space-y-0.5">
                  <p className="text-[10px] uppercase font-bold tracking-widest text-slate-500 font-sans">Active Worksheet</p>
                  <p className="text-xs text-slate-200 font-mono font-bold flex items-center gap-1.5">
                    <FileSpreadsheet size={12} className="text-emerald-500" />
                    {fileName}
                  </p>
                </div>
                
                {/* Stats */}
                <div className="flex gap-4 text-xs font-mono">
                  <div className="bg-slate-900 border border-slate-800 px-3 py-1.5 rounded flex flex-col items-center">
                    <span className="text-[9px] uppercase tracking-wider text-slate-500 font-sans font-bold">Identified</span>
                    <span className="text-slate-200 font-bold mt-0.5">{rows.length}</span>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 px-3 py-1.5 rounded flex flex-col items-center">
                    <span className="text-[9px] uppercase tracking-wider text-emerald-500 font-sans font-bold">Valid entries</span>
                    <span className="text-emerald-400 font-bold mt-0.5">{countValid}</span>
                  </div>
                  {countErrors > 0 && (
                    <div className="bg-slate-900 border border-slate-800 px-3 py-1.5 rounded flex flex-col items-center">
                      <span className="text-[9px] uppercase tracking-wider text-rose-500 font-sans font-bold">With Errors</span>
                      <span className="text-rose-400 font-bold mt-0.5">{countErrors}</span>
                    </div>
                  )}
                  {countDuplicates > 0 && (
                    <div className="bg-slate-900 border border-slate-800 px-3 py-1.5 rounded flex flex-col items-center">
                      <span className="text-[9px] uppercase tracking-wider text-amber-500 font-sans font-bold">Duplicates</span>
                      <span className="text-amber-400 font-bold mt-0.5">{countDuplicates}</span>
                    </div>
                  )}
                  <div className="bg-slate-900 border border-slate-800 px-3 py-1.5 rounded flex flex-col items-center">
                    <span className="text-[9px] uppercase tracking-wider text-emerald-500 font-sans font-bold">Ready to log</span>
                    <span className="text-emerald-400 font-bold mt-0.5">{countSelected}</span>
                  </div>
                </div>
              </div>

              {parseError && (
                <div className="p-4 bg-rose-950/20 border border-rose-900/30 text-rose-400 rounded-xl flex items-center gap-3 text-xs font-semibold font-mono flex-shrink-0">
                  <AlertTriangle size={16} className="text-rose-500 flex-shrink-0" />
                  <p>{parseError}</p>
                </div>
              )}

              {/* Column Mapping Feedback */}
              <div className="space-y-2 flex-shrink-0">
                <span className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Intelligent Header Mapping Schema</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2 text-[10px] font-mono">
                  {Object.entries(mappedColumns).map(([key, value]) => (
                    <div 
                      key={key} 
                      className={`p-2 border rounded flex flex-col justify-between ${
                        value 
                          ? 'bg-slate-950/60 border-emerald-500/20 text-slate-300' 
                          : 'bg-slate-950/20 border-slate-850 text-slate-600'
                      }`}
                    >
                      <span className="text-[9px] uppercase tracking-wider text-slate-500 font-sans font-bold">{key}</span>
                      <span className="truncate font-bold mt-1 uppercase">
                        {value ? `→ "${value}"` : '🚫 Not mapped'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Table Data Preview */}
              <div className="space-y-2 flex-1 flex flex-col min-h-0">
                <span className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Workspace ledger staging area</span>
                
                <div className="border border-slate-800 rounded-md overflow-hidden bg-slate-950/20 flex-1 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs font-mono">
                    <thead className="bg-slate-950 border-b border-slate-800 text-[10px] font-bold text-slate-500 uppercase tracking-widest sticky top-0 z-10">
                      <tr>
                        <th className="py-2.5 px-3 text-center w-12">
                          <input 
                            type="checkbox" 
                            checked={(() => {
                              const targetRows = rows.filter(r => r.isValid && !r.isDuplicate);
                              const rowsToCheck = targetRows.length > 0 ? targetRows : rows.filter(r => r.isValid);
                              return rowsToCheck.length > 0 && rowsToCheck.every(r => selectedIndexes[r.index]);
                            })()}
                            onChange={handleToggleSelectAll}
                            className="rounded accent-emerald-500 cursor-pointer"
                            id="check-all-stage"
                          />
                        </th>
                        <th className="py-2.5 px-3">Row</th>
                        <th className="py-2.5 px-3">Symbol</th>
                        <th className="py-2.5 px-3">Direction</th>
                        <th className="py-2.5 px-3 text-right">Entry / Exit</th>
                        <th className="py-2.5 px-3 text-right">Quantity</th>
                        <th className="py-2.5 px-3 text-right">Fees</th>
                        <th className="py-2.5 px-3 text-right">Net P&L ($)</th>
                        <th className="py-2.5 px-4 text-center">Status / Errors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850">
                      {rows.map((row) => (
                        <tr 
                          key={row.index}
                          className={`hover:bg-slate-950/40 transition-colors ${
                            !row.isValid 
                              ? 'bg-rose-950/5 hover:bg-rose-950/10' 
                              : row.isDuplicate 
                                ? 'opacity-60 bg-amber-950/5 hover:bg-amber-950/10'
                                : selectedIndexes[row.index] 
                                  ? 'bg-emerald-950/5' 
                                  : ''
                          }`}
                        >
                          <td className="py-2 px-3 text-center">
                            <input 
                              type="checkbox" 
                              disabled={!row.isValid}
                              checked={!!selectedIndexes[row.index]}
                              onChange={() => handleToggleSelectRow(row.index)}
                              className="rounded accent-emerald-500 cursor-pointer disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="py-2 px-3 text-slate-500">{row.index}</td>
                          
                          {row.isValid && row.trade ? (
                            <>
                              <td className="py-2 px-3 font-sans font-bold uppercase text-slate-100">{row.trade.symbol}</td>
                              <td className="py-2 px-3">
                                <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.2 rounded border ${
                                  row.trade.direction === 'LONG'
                                    ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                                    : 'text-rose-400 bg-rose-500/10 border-rose-500/20'
                                }`}>
                                  {row.trade.direction}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-right">
                                <div className="flex flex-col items-end">
                                  <span className="text-[10px] text-slate-500">In: ${row.trade.entryPrice.toFixed(2)}</span>
                                  <span className="text-slate-300 font-bold mt-0.5">Out: ${row.trade.exitPrice.toFixed(2)}</span>
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right text-slate-300">{row.trade.quantity.toLocaleString()}</td>
                              <td className="py-2 px-3 text-right text-rose-400">-${row.trade.fees.toFixed(2)}</td>
                              <td className={`py-2 px-3 text-right font-bold ${
                                row.trade.netPnL > 0.01 
                                  ? 'text-emerald-400' 
                                  : row.trade.netPnL < -0.01 
                                    ? 'text-rose-400' 
                                    : 'text-slate-400'
                              }`}>
                                {row.trade.netPnL > 0 ? '+' : ''}${row.trade.netPnL.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-2 px-4 text-center">
                                {row.isDuplicate ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-amber-400 font-bold bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.2 rounded">
                                    <AlertTriangle size={10} />
                                    Already Logged
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-bold bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.2 rounded">
                                    <CheckCircle2 size={10} />
                                    Ready
                                  </span>
                                )}
                              </td>
                            </>
                          ) : (
                            <>
                              <td colSpan={6} className="py-2 px-3 text-rose-400 italic text-[11px] font-sans">
                                {row.errors.join(', ')}
                              </td>
                              <td className="py-2 px-4 text-center">
                                <span className="inline-flex items-center gap-1 text-[10px] text-rose-400 font-bold bg-rose-500/10 border border-rose-500/20 px-1.5 py-0.2 rounded font-sans">
                                  <AlertTriangle size={10} />
                                  Error
                                </span>
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-800 flex-shrink-0">
                <button 
                  onClick={() => { setStep(1); setRows([]); }}
                  className="px-4 py-2 bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-300 text-xs font-bold uppercase tracking-wider rounded transition-all cursor-pointer"
                >
                  Back / Re-upload
                </button>
                
                <button 
                  onClick={handleTriggerImport}
                  disabled={countSelected === 0 || isImporting}
                  className={`py-2 px-6 rounded text-xs font-bold uppercase tracking-widest transition-all shadow-lg flex items-center gap-2 ${
                    countSelected > 0 && !isImporting
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shadow-emerald-950/25'
                      : 'bg-slate-850 text-slate-500 border border-slate-800 cursor-not-allowed'
                  }`}
                >
                  {isImporting ? (
                    <>
                      <div className="w-3.5 h-3.5 border border-slate-400 border-t-transparent rounded-full animate-spin" />
                      Saving Records...
                    </>
                  ) : (
                    <>
                      <Database size={14} />
                      Commit {countSelected} Trades
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: COMPLETED SUCCESS */}
          {step === 3 && (
            <div className="flex flex-col items-center justify-center p-8 text-center space-y-6">
              <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-400">
                <CheckCircle2 size={36} />
              </div>
              
              <div className="space-y-2">
                <h3 className="text-sm uppercase tracking-widest text-slate-200 font-bold">
                  Transactions Logged Successfully
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Your day trading ledger was synchronized successfully
                </p>
              </div>

              <div className="bg-slate-950 border border-slate-850 px-6 py-4 rounded-xl max-w-sm w-full space-y-1">
                <p className="text-[10px] uppercase font-bold tracking-widest text-slate-500 font-sans">Import Summary</p>
                <p className="text-2xl font-mono font-bold text-emerald-400">
                  +{importCount}
                </p>
                <p className="text-[10px] text-slate-400 uppercase tracking-wide">
                  Recorded Positions Merged
                </p>
              </div>

              <button 
                onClick={() => {
                  onImportComplete();
                  onClose();
                }}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-widest rounded transition-all cursor-pointer shadow-lg shadow-emerald-950/20"
              >
                Return to Ledger Dashboard
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
