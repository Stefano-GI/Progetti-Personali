# Bot Traiding

Un bot in Python che prova a fare trading sulle crypto (Binance) in modo automatico. Lo avevo pensato per decidere da solo quando comprare e vendere, gestendo anche il rischio e il capitale.

Quello che ho fatto io è l'idea e la struttura: un modulo che raccoglie i dati di mercato, uno che dà il segnale (modelli di machine learning, una rete LSTM e un po' di analisi del sentiment), uno che calcola stop loss e take profit, e le notifiche su Telegram.

Qui ho lasciato solo le parti che mostrano come ragiona: la gestione del rischio, il backtest e la gestione del capitale. Chiavi, dati e modelli allenati non sono inclusi.

Tecnologie: Python, PyTorch, scikit-learn, XGBoost, ccxt, SQLite, Telegram.

Stato: prototipo, lo usavo solo per prove.
