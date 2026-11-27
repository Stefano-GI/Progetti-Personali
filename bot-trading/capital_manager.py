import ccxt
import logging
import os
import json

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

def fetch_account_balance(api_key: str, secret: str, currency: str = "USDT", test_mode: bool = True) -> float:
    try:
        exchange = ccxt.binance({
            'apiKey': api_key,
            'secret': secret,
            'enableRateLimit': True,
        })
        if test_mode:
            exchange.set_sandbox_mode(True)
        balance = exchange.fetch_balance()
        available = float(balance.get(currency, {}).get('free', 0))
        logging.info("Saldo attuale per %s: %.2f", currency, available)
        return available
    except Exception as e:
        logging.error("Errore nel prelevare il saldo: %s", e)
        return 0.0

def load_capital(filename: str = "capital.json") -> float:
    if os.path.exists(filename):
        with open(filename, "r") as file:
            data = json.load(file)
            return float(data.get("current_capital", 0))
    else:
        return 0.0

def save_capital(current_capital: float, filename: str = "capital.json") -> None:
    data = {"current_capital": current_capital}
    with open(filename, "w") as file:
        json.dump(data, file, indent=4)
