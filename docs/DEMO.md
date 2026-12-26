# TrendLens viva guide

**26 December 2026 update** · [Latest results, training and viva answers](DECEMBER.md) · [Presentation](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/viva) · [Experiments](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#experiments)

[Updated results and viva questions](SYNOPSIS_AUDIT.md) · [Try the new experiments](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#experiments)

[Public demo](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site) · [Model evidence](../live/models/global.json) · [Deployment options](../ops/README.md)

## Teen minute ka demo

1. **Sources & methods** kholo. Har feed ka time aur live ya saved status dikhao. 39 YouTube channels ke saath Mastodon, Hacker News aur Bluesky bhi hain. Ye selected sample hai.
2. **YouTube watchlist** mein score wale video ko kholo. Abhi 10,000 views hain toh agle 24 ghante ka target kam se kam 15,000 views hai. Tree SHAP se dikhao ki kis input ne score badhaya ya ghataya. Ye association hai. Isse cause prove nahi hota.
3. **Prediction history** par original score, due time aur observed views dikhao. Pehla valid count 24 ghante se 25 ghante 15 minute ke beech aana chahiye. Data miss hua toh Unknown rahega. Verified predictions hi live accuracy mein aati hain.
4. **Model monitor** mein same 2,028 historical IN + US videos par pehle 1,487 aur ab 1,502 correct dikhao. 74.06% historical accuracy hai. Brand new channels ke simulation mein 72.58% tha. Test comparison development mein dekha gaya tha. Ab agla fair test future observations hain.
5. **Cross-platform trends** mein ek shared topic aur original sources kholo. Unrelated titles bhi similar words use kar sakte hain. Semantic matching optional download hai.
6. **Sentiment lab** mein “ye bahut accha hai” aur “accha nahi hai” compare karo. **Daily briefing** mein source links verify karo. **Visual trends** mein apni image ya video use karo. File browser mein process hoti hai.
7. **Temporal graph model** mein community select karke uske neighbours aur forecast replay dikhao. Ye historical JODIE Reddit experiment hai. YouTube score alag trained model deta hai.

## Interview mein seedhe jawab

- **Data cleaning kaise ki?** Invalid IDs, invalid dates, repeated chart rows aur decreasing view pairs hataaye. Ek video ka ek consecutive-day example liya. Cross-country duplicate ko training aur test mein split nahi kiya.
- **Accuracy improved kyun?** Naye experiment mein zyada markets, extra inputs aur XGBoost saath badle. Har change ka individual contribution jaanne ke liye alag ablation chahiye.
- **Kya bot identify hota hai?** Tag burst aur high uses per account review ke signals hain. Kisi account ko bot declare karne ke liye evidence kaafi nahi hai.
- **Auto-training kab hoti hai?** 100 valid outcomes ke baad chronological validation ke saath calibration check hota hai. Full tree model ko alag train, log aur approve karna padta hai.
- **Live deployment mein kya hai?** Public Worker, database, hourly collection aur browser inference. PostgreSQL, FastAPI, Kafka, Spark aur Kubernetes ke liye separate setup repository mein hai. Email aur Telegram opt-in hain.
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
