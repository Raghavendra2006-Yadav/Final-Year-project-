# Viva demo guide

## Public website ka 2-minute demo

[TrendLens kholo](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site). Website public hai. Teachers ko login karne ki zaroorat nahi hai.

1. **Overview** par online feeds ka count dikhao. **Sources & methods** mein har source ka capture time hai. Agar network slow hai to saved data ka label dikhega. Visible tab har 5 minute mein refresh karta hai.
2. **YouTube** mein score wale video par click karo. Maan lo abhi 10,000 views hain. Target agle 24 hours mein 15,000 views ka hai. Model age, views aur views per hour dekhta hai. Har bar log-odds ka contribution dikhata hai. Dash ka matlab input training range ke bahar hai.
3. **Hashtags** mein kisi tag ka 7-day history kholo. Latest UTC day incomplete ho sakta hai. **Export CSV** se displayed records download karo.
4. **Sentiment** mein “I love this amazing product” aur “This is awful and terrible” try karo. Pehli baar model download hota hai. Yeh English text ka tone classify karta hai. Hindi aur Hinglish par result reliable nahi maana ja sakta.
5. **Graph model** par Community 002 select karo. Blue line actual comments aur green line previous intervals se banaya hua forecast hai. Neeche network mein 076 par click karo. Ab linked community ka forecast dikhega. Shared authors ya posts ke messages remove karne se kitna difference hua, woh side ke bars dikhate hain.

**Viva mein kaunsa model kis data par chalega?** Reddit ke 672,447 historical interactions se temporal graph experiment bana. YouTube ka alag logistic regression India aur US ke historical trending videos par train hua. Uska 0.776 ROC-AUC ranking ka metric hai. Ise 77.6% accuracy nahi bolna. BERT-tiny English text ke liye pretrained classifier hai. Live refresh se models retrain nahi hote.

## Local Streamlit walkthrough in 3 minutes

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
