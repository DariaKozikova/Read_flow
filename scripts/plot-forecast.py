import json
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

root = Path(__file__).resolve().parents[1]
report = json.loads((root / 'test-results/forecast-experiment.json').read_text(encoding='utf-8'))
labels = ['Усі сесії', 'Останні 5 сесій', 'Лінійні ваги давності']
values = [x['maeMinutes'] for x in report['results']]
fig, ax = plt.subplots(figsize=(9, 4.7), layout='constrained')
bars = ax.bar(labels, values, color=['#b9c3cc', '#506b57', '#d6b477'], width=.58, edgecolor='#303030')
ax.set_ylabel('Середня абсолютна похибка, хв', fontsize=12)
ax.set_ylim(0, max(values) * 1.2)
ax.tick_params(axis='both', labelsize=11)
ax.set_axisbelow(True)
ax.grid(axis='y', alpha=.25)
for bar, value in zip(bars, values):
    ax.text(bar.get_x() + bar.get_width()/2, value + 1.3, f'{value:.2f}'.replace('.', ','), ha='center', fontsize=12)
ax.spines[['top', 'right']].set_visible(False)
fig.savefig(root / 'test-results/forecast-accuracy.png', dpi=220)
fig.savefig(root / 'test-results/forecast-accuracy.svg')
