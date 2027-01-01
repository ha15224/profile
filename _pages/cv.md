---
layout: archive
title: "CV"
permalink: /cv/
author_profile: true
redirect_from:
  - /resume
---

{% include base_path %}

## Education

* **2026/04**: Enrolled in Ph.D. Program, Department of Aeronautics and Astronautics, Graduate School of Engineering, Kyoto University (京都大学大学院 工学研究科 航空宇宙工学専攻 博士後期課程 入学)
* **2026/03**: M.Eng., Department of Aeronautics and Astronautics, Graduate School of Engineering, Kyoto University (京都大学大学院 工学研究科 航空宇宙工学専攻 修士課程 修了)
* **2024/03**: B.Eng., Faculty of Engineering, Kyoto University (京都大学 工学部 卒業)

## Research History

During my undergraduate program, I studied global optimization methods for spacecraft trajectories based on the stochastic Newton method. By applying stability analysis of control systems to optimization algorithms, I extended conventional local optimization methods to enable global search.

During my master's program, I combined genetic algorithms with Newton-method-based local optimization to design and optimize Low-Thrust Multiple Gravity Assist (LTGA) trajectories.

Currently, I am developing these works further by integrating machine learning to improve global search efficiency with high-precision trajectory optimization techniques based on optimal control theory.

## Publications

{% if site.publication_category -%}
{%- for category in site.publication_category -%}
{%- assign title_shown = false -%}
{%- for post in site.publications reversed -%}
{%- if post.category != category[0] -%}{%- continue -%}{%- endif -%}
{%- unless title_shown -%}
<h3>{{ category[1].title }}</h3>
<ul>
{%- assign title_shown = true -%}
{%- endunless -%}
{% include archive-single-cv.html %}
{%- endfor -%}
{%- if title_shown -%}
</ul>
{%- endif -%}
{%- endfor -%}
{%- else -%}
<ul>
{%- for post in site.publications reversed -%}
{% include archive-single-cv.html %}
{%- endfor -%}
</ul>
{%- endif %}

## Presentations / Talks

<ul>
{%- for post in site.talks reversed -%}
{% include archive-single-talk-cv.html %}
{%- endfor -%}
</ul>

## Awards

* **The Award of the Excellent Student Presentation**, The Executive Committee of the 68th Annual Conference of the Institute of Systems, Control and Information Engineers, May 24, 2024.

## Scholarships & Fellowships

* **Korea–Japan Joint Government Scholarship for Undergraduate Students in Science and Engineering (日韓共同理工系学部留学生制度)**
  * Period: 4 years (Undergraduate program)
  * Sponsor: Government of Japan (MEXT)
  * Affiliation: Kyoto University, Faculty of Engineering, School of Engineering Science
* **Japanese Government (MEXT) Scholarship — Research Student (Embassy Recommendation / 大使館推薦による国費外国人留学生)**
  * Period: 5 years total (2 years Master's program, 3 years Ph.D. program)
  * Sponsor: Government of Japan (MEXT)
  * Affiliation: Kyoto University, Graduate School of Engineering, Department of Aeronautics and Astronautics

## Awarded Grants

* **Yazaki Memorial Foundation for Science and Technology (公益財団法人矢崎科学技術振興記念財団)** — International Exchange Grant (国際交流援助・研究発表)
  * Paper: *Free-Horizon Newton Method for Nonlinear Optimal Control*
  * Conference: IEEE Conference on Decision and Control (CDC 2026)
  * Venue: Hilton Hawaiian Village Waikiki Beach Resort, Honolulu, Hawaii, USA
  * Period: December 13–20, 2026

## Languages/Qualifications

* **Korean**: Mother tongue
* **English**:
  * TOEFL iBT: 116/120 (2022)
* **Japanese**:
  * 日本語能力試験 (JLPT): N1 (2019)
