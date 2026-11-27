import sqlite3
import pandas as pd
import logging
import numpy as np
from config import DATABASE_PATH

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

class Backtester:
    def __init__(self, db_path: str = DATABASE_PATH):
        self.db_path = db_path
        
    def load_data(self, symbol: str = "BTC/USDT", timeframe: str = "1h") -> pd.DataFrame:
        with sqlite3.connect(self.db_path) as conn:
            query = f"SELECT * FROM binance_ohlcv WHERE symbol='{symbol}'"
            df = pd.read_sql(query, conn)
        if df.empty:
            logging.error("Nessun dato storico trovato per %s", symbol)
            return None
        if "timestamp" in df.columns:
            df["timestamp"] = pd.to_datetime(df["timestamp"])
        return df

    def simulate_strategy(self, df: pd.DataFrame, signal_function) -> pd.DataFrame:
        df["signal"] = df.apply(signal_function, axis=1)
        return df[["timestamp", "close", "signal"]]

    def performance_metrics(self, df: pd.DataFrame) -> dict:
        returns = []
        position = None
        for _, row in df.iterrows():
            if row["signal"] == "BUY" and position is None:
                position = row["close"]
            elif row["signal"] == "SELL" and position is not None:
                ret = (row["close"] - position) / position
                returns.append(ret)
                position = None
        total_return = np.sum(returns) if returns else 0
        win_ratio = (sum(1 for r in returns if r > 0) / len(returns)) if returns else 0
        logging.info("Performance metrics: Total return: %.2f%%, Win ratio: %.2f%%", total_return*100, win_ratio*100)
        return {"total_return": total_return, "win_ratio": win_ratio}

def simple_signal_function(row) -> str:
    return "BUY" if row["close"] < row["open"] else "SELL"

if __name__ == "__main__":
    backtester = Backtester()
    df = backtester.load_data(symbol="BTC/USDT", timeframe="1h")
    if df is not None:
        df_signals = backtester.simulate_strategy(df, simple_signal_function)
        metrics = backtester.performance_metrics(df_signals)
        print(metrics)
