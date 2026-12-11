# Presentation guide

A short walkthrough of every decision in the project, in plain words, and practice questions with answers. All three of you should read the whole thing, not only your own part. The real scores are on the Results page and in `docs/results.md` once you run `uv run python scripts/run_all.py`.

## The project in one minute

We take the Adult census data from 1994 (48,842 people) and predict whether a person earned more than $50K a year. The raw files are messy on purpose: missing values written as "?", hidden spaces, two spellings of the target, duplicates, outliers and skew. We find every problem, fix it, train two models, score them on people they never saw, and show it all in a web app with a page for each of the seven steps.

## Who presents what

This follows the work split in the PRD.

- Member 1: Steps 1 and 2, and how the app is built (the overview, the step track, FastAPI and the web page).
- Member 2: Steps 3 and 4, the cleaning and what the clean data shows.
- Member 3: Steps 5, 6 and 7, the models, the results and the Predict page.

## A demo order that works

1. Start the app before the presentation: `uv run uvicorn app.main:app --port 8003`, then open http://localhost:8003. The data is already loaded.
2. Start the app a minute before you present. It runs all 7 steps by itself with Quick training, so every page is ready and nothing is slow during the demo. If you want the tuned models in the demo, choose Tuned on the Overview and press Run all steps before you start, because tuning takes a minute or two.
3. Walk through the steps with the → key. Each page starts with "What this step does".
4. On Step 3, show the fill or drop comparison. On Step 6, move the threshold slider. On Step 7, press Fill with a real person.
5. If there is time, run Step 5 again in Tuned mode to show the cross-validation charts. It takes a minute or two.

## Every decision, step by step

### Step 1: load

- We read both UCI files, `adult.data` and `adult.test`, and stack them into one table, because together they are the whole dataset. We make our own 80/20 split later, so we control it.
- The files have no header row, so we name the 15 columns ourselves.
- `adult.test` starts with a line that is not data, so we skip it.
- We add a `source` column that records which file each row came from, because the two files write the target differently.
- We change nothing else. Cleaning here would hide the problems we need to show in Step 2.
- The app downloads the files on its first start and runs this step by itself, so the data is ready when the page opens.

### Step 2: explore the raw data

- We count and chart every problem before fixing anything, so each fix in Step 3 is backed by evidence.
- Missing values are written as "?", so pandas does not see them as missing. We count "?" ourselves.
- The target looks like it has four classes (`<=50K`, `>50K`, `<=50K.`, `>50K.`) because of the full stops in the test file.
- Box plots show the 99999 cap in capital gain and people working 99 hours.
- Histograms show that capital gain and capital loss are almost always 0, with a few huge values.
- The bar charts of the top categories show where the "?" values hide.

### Step 3: clean and preprocess

The 12 actions run in this order:

1. Strip the hidden spaces from every text value.
2. Turn "?" into real missing values.
3. Remove the full stops from the target labels and map them to 0 (`<=50K`) and 1 (`>50K`).
4. Drop our `source` helper column.
5. Remove exact duplicate rows.
6. Fill missing values with the most common value of each column (or drop those rows, if you choose that).
7. Drop `education`, because `education_num` holds the same information as a number.
8. Drop `fnlwgt`, because it is a census sampling weight, not something about the person.
9. Cap `hours_per_week` at the 1st and 99th percentiles.
10. Add a flag column for capital gain equal to 99999, because that value is a cap, not a real amount.
11. Apply log(1 + x) to capital gain and capital loss, to shrink the huge values. 0 stays 0.
12. Group countries with fewer than 50 rows into "Other".

Why fill instead of drop: dropping loses several thousand people, and the comparison on the page shows the share earning more than $50K moves only a little. Filling keeps everyone and only guesses a few text values.

The scaling and the one-hot encoding are not part of this step's table. They happen inside the model pipeline in Step 5, so they are learned from the training rows only.

### Step 4: explore the clean data

- The before and after numbers prove the cleaning worked: no missing values, no duplicates, two target labels.
- The distributions show what the log transform and the capping did.
- The income charts show the patterns the models will use: more education, being married, working in professional or managerial jobs, being older (up to middle age) and working more hours all go with a higher share earning more than $50K. Men in this 1994 data earn more than $50K far more often than women.

### Step 5: train the models

- We split the clean data 80/20, stratified, so both parts have the same share of people earning more than $50K. The test part is kept aside until Step 6.
- Each model sits in a pipeline: StandardScaler for the numbers, OneHotEncoder for the text, then the model. The pipeline is fitted on the training rows only, so nothing about the test set leaks in.
- Logistic Regression is the simple baseline. It is fast and its coefficients show which features push a prediction up or down.
- Random Forest (100 trees) can learn patterns that are not straight lines, like how age matters differently at different education levels.
- Both use `class_weight="balanced"`, so the smaller ">50K" group counts as much as the larger one.
- Tuned mode tries a few settings for each model with 5-fold cross-validation and keeps the one with the best F1: C for Logistic Regression (alpha = 1/C in newer scikit-learn), and max depth and minimum samples per leaf for Random Forest. Quick mode uses sensible defaults.
- The trained models are saved with the cleaning settings in `models/`, so Predict can use them without training again.

### Step 6: evaluate

- Everything is scored on the 20% test set the models never saw.
- A baseline that always says "<=50K" is about 76% accurate and finds no one, so accuracy alone is misleading. We report precision, recall, F1 and ROC-AUC too, and F1 picks the best model.
- The confusion matrix shows the two kinds of mistake: false alarms (said ">50K", really less) and missed people (said "<=50K", really more).
- The threshold slider shows the trade-off: a lower threshold finds more high earners but raises more false alarms.
- Feature importance (Random Forest) and coefficients (Logistic Regression) show what each model learned.
- The groups table shows how well the best model works for each sex and race group, because the data includes them and a model can treat groups differently.
- The discussion on the page is written from the real numbers each time it runs.

### Step 7: the web app and Predict

- FastAPI serves the page and one API route per step. Each route calls one module in `src/`, so the app never repeats the step logic.
- The front end is plain HTML, CSS and JavaScript with no build step, so it runs with one command.
- Predict takes a person's answers in everyday units, cleans them with the same settings Step 3 learned, and shows each model's chance of earning more than $50K.
- For Logistic Regression it also lists which answers moved the prediction most: each feature's weight times its scaled value.
- Fill with a real person picks someone from the test set, so you can check the models against their real income.

## Practice questions

1. **Why this dataset?** It is real census data with genuine problems of every kind the course asks for, a mix of numeric and text columns, and a prediction that is easy to explain and try in a form.

2. **Why combine the two files and then split again?** The two files spell the target differently, so they have to be cleaned together anyway. Making our own stratified 80/20 split with a fixed random seed gives us control over the test set and makes the results repeatable.

3. **Why not clean anything in Step 1?** Step 2 has to show the problems. If Step 1 cleaned them, we would have nothing to prove the cleaning was needed.

4. **How did you find the missing values if pandas said there were none?** They are written as "?" with a space in front. We counted "?" ourselves in Step 2 and turned them into real missing values in Step 3.

5. **Why fill missing values with the most common value instead of dropping?** Dropping loses several thousand people, and the comparison on Step 3 shows the share earning more than $50K moves only a little. The missing values are in only three text columns, so a mode fill guesses little.

6. **Why drop education and fnlwgt?** `education` is the same as `education_num` in words, so keeping both counts it twice. `fnlwgt` is how many people a row stands for in the census, not a trait of the person.

7. **Why the log transform?** Capital gain and loss are 0 for most people and huge for a few. log(1 + x) shrinks the huge values so they do not dominate, and keeps 0 as 0.

8. **Why scale and encode inside the pipeline?** So they are learned from the training rows only. Fitting the scaler on all the data would let information from the test set leak into training.

9. **Why stratify the split?** Only about a quarter of the people earn more than $50K. Stratifying keeps that share the same in the train and test parts, so the test score is fair.

10. **Why two models?** One simple and explainable, one more flexible. Comparing them shows whether the extra complexity pays off.

11. **What does class_weight="balanced" do?** It makes mistakes on the smaller ">50K" group cost more, so the model does not just predict "<=50K" for everyone. The price is more false alarms, so precision drops while recall rises.

12. **What is cross-validation for?** To choose settings without touching the test set. Each setting is scored on 5 different held-out parts of the training data, and the average is more reliable than one split.

13. **Why F1 and not accuracy?** Always saying "<=50K" is about 76% accurate and useless. F1 combines precision and recall for the ">50K" group, so a model only scores well if it actually finds high earners.

14. **What does ROC-AUC mean?** The chance that the model gives a random high earner a higher score than a random person who earns less. 0.5 is a coin flip and 1 is perfect. It does not depend on the threshold.

15. **What is the difference between precision and recall here?** Precision: of the people the model says earn more than $50K, how many really do. Recall: of the people who really earn more, how many the model finds.

16. **Why 0.5 as the threshold?** It is the default. The slider on Step 6 shows that a lower threshold finds more high earners with more false alarms. The right choice depends on which mistake costs more.

17. **Is the model overfitting?** Compare the training F1 with the test F1 on the Train and Results pages. A small gap means it learned patterns that carry over. Limiting the tree depth and the leaf size keeps the Random Forest from memorising.

18. **Is the model fair?** Not fully. The groups table shows the model finds a different share of high earners among women and men. It learns from 1994 data, where those gaps were real, so it repeats them. That is why it should not be used to make decisions about real people.

19. **How does Predict handle a new person?** It turns the form into the same format as the training data with the cleaning settings saved from Step 3 (education name to number, hours capped, log of capital amounts, rare countries to "Other"), then the saved pipeline scales, encodes and predicts.

20. **Why a web app instead of Streamlit or a desktop app?** We wanted full control of the design, and a plain web page with FastAPI runs with one command, with no build step, and keeps all the machine learning in Python.

## Words to have ready

- **One-hot encoding:** one 0/1 column per text value, so a model can use text.
- **Standard scaling:** shift and stretch each number so it has mean 0 and spread 1.
- **Stratified split:** a split that keeps the same share of each class in both parts.
- **Data leakage:** when information from the test set reaches training, which makes scores look better than they are.
- **Baseline:** the simplest possible guess, here always "<=50K", that a real model has to beat.
