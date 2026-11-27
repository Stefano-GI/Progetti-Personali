import logging

class RiskManager:
    def __init__(self, capital: float, risk_per_trade: float = 0.1):
        self.capital = capital
        self.risk_per_trade = risk_per_trade

    def update_capital(self, new_capital: float) -> None:
        self.capital = new_capital
        logging.info("Capitale aggiornato nel RiskManager: %.2f", self.capital)

    def calculate_stop_loss(self, entry_price: float, atr: float = None, volatility: float = None, trade_type: str = "BUY") -> float:
        if atr is not None:
            risk_distance = atr
        elif volatility is not None:
            risk_distance = entry_price * volatility
        else:
            risk_distance = entry_price * 0.01
        return entry_price - risk_distance if trade_type.upper() == "BUY" else entry_price + risk_distance

    def calculate_take_profit(self, entry_price: float, atr: float, risk_reward_ratio: float, trade_type: str) -> float:
        try:
            target_distance = risk_reward_ratio * float(atr)
            return entry_price + target_distance if trade_type.upper() == "BUY" else entry_price - target_distance
        except Exception as e:
            logging.error("Errore nel calcolo del take profit: %s", e)
            return entry_price

    def calculate_position_size(self, entry_price: float, stop_loss: float, confidence: float = 0.5) -> float:
        """
        Calcola la dimensione della posizione in modo dinamico:
        Usa un risk_multiplier base ridotto (base_multiplier = 5) e, se la fiducia è alta (>= 0.8), lo aumenta moderatamente.
        """
        base_multiplier = 5  # Ridotto da 10
        risk_multiplier = base_multiplier
        if confidence >= 0.8:
            risk_multiplier *= 1.2  # Incremento moderato
        risk_amount = self.capital * self.risk_per_trade * risk_multiplier
        per_unit_risk = abs(entry_price - stop_loss)
        if per_unit_risk <= 0:
            return 0
        return risk_amount / per_unit_risk
