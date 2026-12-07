import math
from pathlib import Path
import matplotlib
matplotlib.use("svg")
import matplotlib.pyplot as plt
import numpy as np

out = Path(__file__).parent
plt.rcParams.update({"svg.fonttype": "none", "svg.hashsalt":"sketchpad-v12", "font.family":"DejaVu Sans"})
x = np.linspace(0,4,81)
colors = ["#376499","#415f9c","#d38043","#d27c45","#4f835a"]
for i in range(5):
    fig, ax = plt.subplots(figsize=(3.7,2.6), layout="constrained")
    if i == 0:
        ax.plot(x,np.cos(x), color=colors[0], label="sample signal")
        ax.fill_between(x,np.cos(x)-.12,np.cos(x)+.12,alpha=.16,color=colors[0])
        ax.legend(fontsize=7.65)
    elif i == 1:
        ax.scatter(x[::3],np.sin(x[::3]),s=14,color=colors[1],label="sample signal")
        ax.legend(fontsize=6.65)
    elif i == 2:
        ax.imshow(np.sin(x[:,None])*np.cos(x[None,:]), extent=(0,4,-1,1), aspect="auto", cmap="viridis")
    elif i == 3:
        ax.errorbar(x[::8], np.cos(x[::8]), yerr=.08, lw=.7, capsize=2, color=colors[3])
    else:
        ax.bar([.22,1.48,2.74],[.48,.91,.64],color=colors[4])
    ax.set_title(r"Sample  $T_{\mathrm{SL}}$  vs.  $\alpha$", fontsize=7.65)
    ax.set_xlabel("sample position", fontsize=6.65, color=colors[i])
    ax.set_ylabel(r"Response $\Delta T^2$", fontsize=5.35)
    ax.tick_params(labelsize=5.05)
    fig.savefig(out / f"mpl-v12-{i+1}.svg", metadata={"Date": None, "Creator":"SVG Sketchpad synthetic regression"})
    plt.close(fig)
