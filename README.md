# SV Storyboard

[Open SV Storyboard](https://averrhoaaa.github.io/sv-storyboard-site/)

This is a personal record of what I learned about structural variants (SVs) and IGV. I started with a question: when DNA is rearranged in a sample, why do the reads end up looking the way they do in IGV?

## How I made it

I started with a deletion. I drew the reference and the sample, then followed one read from the sample DNA to its alignment. When I got to paired-end sequencing, I got stuck. How does the sequencer know R1 and R2 are a pair? What happens to the DNA between them? What are we actually measuring when we calculate the distance between the two reads?

I added more frames as I worked through those questions. I used AI to help draw the diagrams and build the site, and revised the explanations whenever I noticed a step I still couldn't explain to myself. Once the deletion made sense to me, I used the same approach for tandem duplications, inversions, insertions, and translocations.

I keep coming back to three questions: **What did the sequencer read? What did alignment tell us? What can we infer only by looking at several reads together?**

The tracks on the site are simplified **toy examples**. The last frame of each case links to examples from IGV or Illumina so I can compare the diagrams with real alignments.

Still learning, still tweaking the storyboard. If a button acts weird or a diagram makes you go “wait, is that right?”, open an issue and tell me where you got stuck. I’ll take another look and fix what I got wrong.
