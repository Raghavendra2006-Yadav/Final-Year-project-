# Viva demo guide

## 3-minute walkthrough

1. **Overview** par Reddit select karo. Pehle batao ki yeh historical data hai. Har point ek 6-hour window ka hai. Blue line actual comments, green dotted line test estimates aur orange diamond next forecast dikhata hai.
2. **Interaction graph** mein Community 002 kholo. Blue links shared authors ko dikhate hain. Green link us community ke discussion stream se connection batata hai. Isse cause-and-effect prove nahi hota.
3. **Model comparison** mein Temporal GNN aur GRU only compare karo. Seed 42 mein graph model ka MAE 13.48 hai aur GRU ka 13.55. Paanch seeds ke average mein GRU ka macro F1 aur MAE dono better the. Model comparison ke neeche five-seed results expand karke dikhao. Macro F1 ko accuracy mat bolna.
4. **Forecast replay** mein Temporal GNN, D30 12h dekho. Discussion 006 ke actual 751 comments the aur estimate 436.7. Model ne sudden spike underestimate kiya. Neeche false alarms aur missed emerging topics filter karo.
5. **Campus demo** ke named events aur hashtags dikhao. Yeh simulated example hai. Apne approved data ke liye **Import CSV** se sample download karke usi ko upload karo aur training chalao.

## Common questions

**Do targets kyun hain?** Trend growth ki direction batata hai. Popularity future volume batati hai. Ek chhota topic tezi se badh sakta hai aur phir bhi uska total volume kam reh sakta hai.

**Data leakage kaise roka?** Pehli 8 windows mein topics select kiye. Thresholds aur scaling training data se aaye. Har prediction apne cutoff tak ka data dekhti hai. Test data se model update nahi kiya.

**Graph ka role kya hai?** Har window mein do relations hain, shared authors aur shared posts. Dono ke alag learnable weights hain. GRU us representation ka 8-window sequence padhta hai.

**Reddit mein real event kahaan hai?** Is benchmark mein ek community ka discussion stream event ka proxy hai. Actual named event ka claim tab karenge jab event labels aur timestamped engagement wala dataset ho.

**Demo ke liye internet zaroori hai?** Pehle dependencies install kar lo. Uske baad built-in dashboard aur benchmark offline chal sakte hain. Original Reddit CSV dobara download karne ke liye internet lagega.
