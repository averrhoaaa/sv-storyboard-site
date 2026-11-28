const byId = (id) => document.getElementById(id);

function setup(example) {
  const { reference_length: length, sample_length: sampleLength, read, duplication, inversion, insertion, translocation, pair } = example;
  const [left, right] = example.deletion ?? duplication ?? inversion ?? insertion ?? translocation;
  const size = right - left;
  const [aMatch, cMatch] = read?.reference_blocks ?? [];
  const trackLength = Math.max(sampleLength, length);
  const span = ([first, second]) => second[1] - first[0];
  const unbalanced = translocation && translocationType === 'unbalanced';
  const patterns = {
    'gain-loss': { label: 'Gain and loss', sample: ['AD', 'CD'], joins: ['AD'], counts: { B: 1, D: 3 } },
    gain: { label: 'Gain only', sample: ['AB', 'CBD'], joins: ['CB', 'BD'], counts: { B: 3 } },
    loss: { label: 'Loss only', sample: ['AD', 'C'], joins: ['AD'], counts: { B: 1 } },
  };
  const pattern = patterns[unbalancedPattern];
  const steps = unbalanced ? [
    ['Balanced or unbalanced?', 'Count each DNA segment across the whole sample, including the unchanged chromosome copies.'],
    ['Sample structure', `Follow the segment changes in this ${pattern.label.toLowerCase()} example.`],
    ['Short-read pairs', 'A fragment spans a new join. Its two sequenced ends map to different reference chromosomes.'],
    ['Long read across the join', 'One continuous read crosses a join. Its two parts map to different reference chromosomes.'],
    ['Read depth and real examples in IGV', 'Compare the depth with the copy counts for this same sample.'],
  ] : translocation ? [
    ['Balanced or unbalanced?', 'Count each DNA segment across the whole sample before and after the rearrangement.'],
    ['Swap the ends', 'Two chromosome ends swap places. Can you find both new joins?'],
    ['One read across a join', 'One read crosses A–D. Where does each part map?'],
    ['Short-read pairs', 'Now the A–D join falls between R1 and R2. What can the pair tell us?'],
    ['Moved or lost?', 'A piece can leave its original spot and still be present elsewhere. Follow B, then count the copies.'],
    ['Read depth and real examples in IGV', 'The A–D join can look the same in both cases. Copy number tells the cases apart.'],
  ] : insertion ? [
    ['Reference DNA', 'In the reference, A ends where C begins.'],
    ['Add segment X', 'The sample has an extra segment between A and C. The white lines mark its two joins.'],
    ['Short-read evidence', 'When do short reads reveal the insertion site, and when can they measure its length?'],
    ['Long read across both joins', 'A longer read can cover A, the whole insert, and C.'],
    ['Insertion with matching flanks', 'What if one end of the insert matches the DNA beside it?'],
    ['Read depth and real examples in IGV', 'A simple insert has no reference bases of its own. If it also adds a copy of a matching flank, depth can rise over that flank.'],
  ] : inversion ? [
    ['Reference DNA', 'A, B and C run in the same order in the reference.'],
    ['Flip segment B', 'B is reversed in the sample. Both ends of B now meet different neighbors. The white lines mark the two new joins.'],
    ['Read inside B', 'Can a read in the middle of B tell us that B flipped?'],
    ['Short-read pairs', 'What if the join falls between R1 and R2, where neither read reaches it?'],
    ['One read spans all of B', 'A long read can start in A, read through all of flipped B, and finish in C.'],
    ['Read depth and real examples in IGV', 'A simple inversion changes direction and keeps the same copy number.'],
  ] : duplication ? [
    ['Reference DNA', 'The reference has one copy of B between A and C.'],
    ['Duplicate segment B', 'A second copy of B sits next to the first. The white line marks the new join from the end of B1 to the start of B2.'],
    ['Reads away from the join', 'A read can land fully inside B1 or B2. Follow two such reads back to the reference.'],
    ['Follow the read', 'One read crosses the new join. Its first part matches the end of B in the reference. Its second part matches the start of B, farther to the left.'],
    ['Compare short and long reads', 'Follow the same join in a short-read pair and in one continuous long read.'],
    ['Read depth and real examples in IGV', 'Reads from the extra copy can pile up on the same reference segment. The depth and the join tell us different things.'],
  ] : [
    ['Reference DNA', `On the reference, segment B runs from ${left} to ${right} (end excluded). It is ${size} bp long.`],
    ['Delete segment B', 'The sample loses segment B. Segments A and C now meet at the white line.'],
    ['Follow the read', `The read crosses the join in the sample. Its left part matches the end of A, and its right part matches the start of C. In the final alignment, the dashed line spans the ${size} bp of B on the reference.`],
    ['Paired-end basics', 'Start with one intact piece of double-stranded DNA. The sequencer reads a short stretch from each end, giving two separate reads from the same fragment.'],
    ['Follow a read pair', `Paired-end sequencing reads both ends of one DNA fragment. Here, the join falls in the middle, between the two reads. R1 maps to A and R2 maps to C. On the reference, B adds ${size} bp to the span, from ${span(pair.sample)} to ${span(pair.reference)} bp.`],
    ['Read depth and real examples in IGV', 'Depth counts the reads with bases aligned at each position. If a copy of B is missing, that copy cannot contribute reads inside B.'],
  ];
  let frame = 0;
  let timer = null;
  const tabs = steps.map(([label], index) => {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = () => { stop(); render(index); };
    byId('steps').append(button);
    return button;
  });

  function track(label, blocks, window = [0, trackLength]) {
    const caption = document.createElement('small');
    caption.textContent = label;
    const row = document.createElement('div');
    row.className = 'track';
    const [windowStart, windowEnd] = window;
    const width = windowEnd - windowStart;
    for (const [start, end, style, label] of blocks) {
      const block = document.createElement('span');
      block.className = `block ${style}`;
      block.style.left = `${100 * (start - windowStart) / width}%`;
      block.style.width = `${100 * (end - start) / width}%`;
      if (style === 'insertion-mark') {
        const badge = document.createElement('span');
        badge.className = 'insertion-badge';
        badge.textContent = label;
        block.append(badge);
      } else {
        block.textContent = label ?? '';
      }
      row.append(block);
    }
    byId('tracks').append(caption, row);
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    byId('play').textContent = 'Play';
  }

  function explain(text) {
    const note = document.createElement('p');
    note.textContent = text;
    byId('tracks').append(note);
  }

  function lessonHeading(text) {
    const heading = document.createElement('h3');
    heading.textContent = text;
    byId('tracks').append(heading);
  }

  function realIgvExample(anchor, description, extraLink) {
    lessonHeading('Real example · Illumina DRAGEN');
    explain(description);
    const links = [
      ['Open the Illumina example', `https://help.dragen.illumina.com/dragen-v4.6/product-guides/dragen-v4.6/dragen-dna-pipeline/sv-calling/sv-igv-tutorial#${anchor}`],
      ...(extraLink ? [extraLink] : []),
    ];
    for (const [label, url] of links) {
      const link = document.createElement('a');
      link.className = 'lesson-source';
      link.textContent = label;
      link.href = url;
      byId('tracks').append(link, document.createElement('br'));
    }
  }

  function check(question, answer) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    const response = document.createElement('p');
    summary.textContent = question;
    response.textContent = answer;
    details.append(summary, response);
    byId('tracks').append(details);
  }

  function pairedEndBasics() {
    const [r1, r2] = pair.control_reference;
    const fragmentLength = span(pair.control_reference);
    const readLength = r1[1] - r1[0];
    const middle = r2[0] - r1[1];
    lessonHeading('Start with one DNA fragment');
    track('Long DNA · two complementary strands', [
      [0, length, 'dna-strand', '5′ → 3′'],
      [0, length, 'dna-strand reverse', '3′ ← 5′'],
    ]);
    const pieces = [[0, 45], [50, 50 + fragmentLength], [55 + fragmentLength, length]];
    track('Break the DNA into pieces · follow the highlighted piece', pieces.flatMap(([start, end], i) => [
      [start, end, i === 1 ? 'dna-strand selected' : 'dna-strand'],
      [start, end, i === 1 ? 'dna-strand reverse selected' : 'dna-strand reverse'],
    ]));
    explain('Size selection keeps a range of fragment lengths. In this example, most fragments are near 200 bp. The instrument will read 50 bases per end even when the fragments have different lengths.');
    const libraryFragment = [
      [0, r1[0], 'adapter'],
      [r1[0], r2[1], 'dna-strand selected', '5′ → 3′'],
      [r1[0], r2[1], 'dna-strand reverse selected', '3′ ← 5′'],
      [r2[1], r2[1] + r1[0], 'adapter'],
    ];
    track(`Zoom in · add adapters to the ${fragmentLength} bp DNA piece`, libraryFragment);
    explain('Purple marks the adapters. Some libraries use PCR to make more copies before loading. PCR-free libraries skip this step.');
    track('Library PCR, when used · copies of the same piece', libraryFragment);
    track('Another copy of the same piece', libraryFragment);
    track('On the flow cell · one cluster holds many copies at one spot', [
      [r1[0], 100, 'cluster-copy'], [r1[0], 100, 'cluster-copy copy-two'],
      [r1[0], 100, 'cluster-copy copy-three'],
    ]);
    explain('On the flow cell, copies of one captured molecule stay at one spot. They start at the same position on their templates. In each cycle, most copies add the same next base. Their combined light lets the instrument call one base for that spot.');
    check('Quick check: One cluster, three cycles. What comes out?', 'One read with three bases. For example, the calls A, C and T become ACT.');
    lessonHeading('Read the same cluster twice');
    track('First pass · R1 reads from the left', [
      [r1[0], r2[1], 'dna-strand reverse'], [...r1, 'a', 'R1 →'],
    ]);
    explain('After R1, the full template is still there. At the same cluster spot, the instrument makes a full complementary strand. A new primer starts from the other end for R2.');
    track('Second pass · R2 reads from the right', [
      [r1[0], r2[1], 'dna-strand'], [...r2, 'c', '← R2'],
    ]);
    explain('Both reads are made 5′ to 3′. The arrows face opposite ways because the two passes start at opposite ends and use opposite templates.');
    track(`Sequenced ends · ${readLength} bp per read`, [
      [...r1, 'a', 'R1 →'],
      [r1[1], r2[0], 'unread', `${middle} bp unread`],
      [...r2, 'c', '← R2'],
    ]);
    explain('R1 and R2 are two separate reads called mates. The shaded middle still exists in this example. Shorter fragments can give overlapping reads.');
    lessonHeading('Keep the pair together');
    explain('The instrument tracks the cluster at the same spot in both passes. FASTQ headers keep that shared ID. Here are two simplified headers for the same pair, before either read is aligned.');
    const headers = document.createElement('pre');
    headers.textContent = 'R1 FASTQ   @cluster-42 1\nR2 FASTQ   @cluster-42 2';
    byId('tracks').append(headers);
    check('Quick check: Can two 50 bp reads tell you the true length of this fragment?', 'No. A 200 bp fragment and a 280 bp fragment can both give two 50 bp reads. The shared ID tells us which reads are mates.');
    lessonHeading('Map the reads and measure the span');
    explain('The aligner checks each read and its reverse complement against the reference. A read that maps forward gets +, and one that maps in reverse gets −. In this library, mates usually face inward. R1 can be on either side.');
    track('On the reference · R1 on the left', [
      [...r1, 'a', 'R1 + →'], [r1[1], r2[0], 'pair-link'], [...r2, 'c', '← R2 −'],
    ]);
    track('On the reference · R2 on the left', [
      [...r1, 'c', 'R2 + →'], [r1[1], r2[0], 'pair-link'], [...r2, 'a', '← R1 −'],
    ]);
    explain(`Measure between the two outer edges of the same pair on the same chromosome. Outer span: ${r2[1]} − ${r1[0]} = ${fragmentLength} bp. The inner gap is ${r2[0]} − ${r1[1]} = ${middle} bp. Direction is a separate check. Compare each pair with the library’s usual span and orientation.`);
    lessonHeading('How long is the unread middle?');
    explain('The sequencer gives us two end sequences and their shared ID. It does not measure the middle of each fragment. Mapping the two ends tells us the gap on the reference. In a region that matches the sample, this is a good estimate of the unread middle.');
    for (const [label, start, end] of [
      ['Normal pair 1', 20, 210],
      ['Normal pair 2', 30, 230],
      ['Normal pair 3', 40, 250],
      ['Pair across the deletion', pair.reference[0][0], pair.reference[1][1]],
    ]) {
      track(`${label} · ${end - start} bp outer span on the reference`, [
        [start, start + readLength, 'read', '→'],
        [start + readLength, end - readLength, 'pair-link'],
        [end - readLength, end, 'read', '←'],
      ]);
    }
    explain(`Expected from the library: use many well-mapped pairs from the same library across the genome. The three normal examples have reference gaps of 90, 100 and 110 bp. This gives a baseline for the unread middle, without assuming a bell-shaped distribution.`);
    explain(`Observed on the reference: the unusual pair spans ${span(pair.reference)} bp, leaving ${span(pair.reference) - 2 * readLength} bp between its reads. Its exact gap in the sample is unknown from those reads alone. One pair could simply come from a longer fragment.`);
    lessonHeading('Three clues on the reference');
    for (const [label, first, second] of [
      ['Deletion · inward arrows, wider span', '→', '←'],
      ['Tandem duplication · outward arrows at the new join', '←', '→'],
      ['Inversion · same-way arrows across one breakpoint', '→', '→'],
    ]) {
      const wide = label.startsWith('Deletion');
      const rightStart = wide ? 230 : 160;
      track(label, [
        [10, 60, 'read', first], [60, rightStart, 'pair-link'],
        [rightStart, rightStart + readLength, 'read', second],
      ]);
    }
    explain('These examples assume a library where normal pairs face inward. Look for several pairs with a similar pattern near a breakpoint. A read that crosses the new join can help locate it more precisely.');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'How do FASTQ and BAM keep track of this?';
    const note = document.createElement('p');
    note.textContent = 'Matching read IDs link the R1 and R2 FASTQ records. In BAM, the FLAG records read order and reference strand separately. TLEN records the template span for this simple same-chromosome example. The typical span is estimated from many normal pairs for the library.';
    details.append(summary, note);
    byId('tracks').append(details);
  }

  function render(index) {
    frame = index;
    tabs.forEach((tab, i) => i === frame
      ? tab.setAttribute('aria-current', 'step') : tab.removeAttribute('aria-current'));
    byId('title').textContent = steps[frame][0];
    byId('description').textContent = steps[frame][1];
    byId('tracks').replaceChildren();
    if (unbalanced) {
      renderUnbalancedTracks();
    } else if (translocation) {
      renderTranslocationTracks();
    } else if (insertion) {
      renderInsertionTracks();
    } else if (inversion) {
      renderInversionTracks();
    } else if (duplication) {
      renderDuplicationTracks();
    } else if (frame === 3) {
      pairedEndBasics();
    } else {
      renderDeletionTracks();
    }
    byId('previous').disabled = frame === 0;
    byId('next').disabled = frame === steps.length - 1;
  }

  function renderUnbalancedTracks() {
    const unit = 60;
    const window = [0, 3 * unit];
    const colors = { A: 'a', B: 'b', C: 'c', D: 'd' };
    const source = { A: ['chr1', 0], B: ['chr1', unit], C: ['chr2', 0], D: ['chr2', unit] };
    const row = (label, blocks) => track(label, blocks, window);
    const chromosome = (label, segments) => row(label, [...segments].map((segment, i) => [
      i * unit, (i + 1) * unit, colors[segment], segment,
    ]));
    chromosome('Reference chr1', 'AB');
    chromosome('Reference chr2', 'CD');
    if (frame === 0) {
      lessonHeading('Balanced · Each segment keeps its copy number');
      explain('A segment can move to another chromosome and still be present in the sample.');
      lessonHeading('Unbalanced · At least one segment changes copy number');
      explain('A sample can gain DNA, lose DNA, or do both. Select one of the three examples above. Each follows the same sample from its new joins to its expected depth.');
      return;
    }
    pattern.sample.forEach((segments, index) => chromosome(`Sample chromosome ${index + 1}`, segments));
    if (frame === 1) {
      chromosome('Other chr1 copy · Unchanged', 'AB');
      chromosome('Other chr2 copy · Unchanged', 'CD');
      explain({
        'gain-loss': 'A joins D. B loses one copy, and D gains one. A and C still have two copies.',
        gain: 'An extra B is inserted between C and D. The original B remains on chr1. The new joins are C–B and B–D.',
        loss: 'D moves from chr2 to chr1 and joins A. This toy example also loses one B. D still has two copies overall. The shortened chromosome 2 ends at C.',
      }[unbalancedPattern]);
      return;
    }
    if (frame === 4) {
      lessonHeading('Expected depth · Same scale for both chromosomes');
      const heights = { 1: 'depth-quarter', 2: 'depth-half', 3: 'depth-three-quarters' };
      for (const segments of ['AB', 'CD']) {
        row(`Coverage on ${source[segments[0]][0]}`, [...segments].map((segment, i) => {
          const count = pattern.counts[segment] ?? 2;
          return [i * unit, (i + 1) * unit, `depth-bar ${heights[count]}`, `${segment} · ${count * 15}×`];
        }));
      }
      explain('Ideal diploid depth: one copy gives 15×, two give 30×, and three give 45×. Real coverage can vary. Compare the depth with the flanks and use the read alignments to identify the new joins.');
      realIgvExample('translocations', 'The Illumina example shows how to inspect a join in split screen. It illustrates cross-chromosome read evidence. The depth plot above is for this toy sample.');
      return;
    }
    for (const join of pattern.joins) {
      const [before, after] = join;
      const [firstChrom, firstStart] = source[before];
      const [secondChrom, secondStart] = source[after];
      const sampleCopy = pattern.sample.find((segments) => segments.includes(join));
      const cut = (sampleCopy.indexOf(join) + 1) * unit;
      const firstEnd = firstStart + unit;
      lessonHeading(`New join · ${before}–${after}`);
      if (frame === 2) {
        row('In the sample · The join falls between R1 and R2', [
          [cut - 38, cut - 10, colors[before], 'R1 →'],
          [cut - 10, cut + 10, 'pair-link'],
          [cut + 10, cut + 38, colors[after], '← R2'], [cut, cut, 'junction'],
        ]);
        row(`Reference ${firstChrom} · R1 maps to ${before}`, [[firstEnd - 38, firstEnd - 10, colors[before], 'R1 →']]);
        row(`Reference ${secondChrom} · R2 maps to ${after}`, [[secondStart + 10, secondStart + 38, colors[after], '← R2']]);
      } else {
        row('In the sample · One continuous read', [
          [cut - 35, cut + 35, 'read', 'Long read'], [cut, cut, 'junction'],
        ]);
        row(`Reference ${firstChrom} · First part maps to ${before}`, [[firstEnd - 35, firstEnd, colors[before], 'Part 1']]);
        row(`Reference ${secondChrom} · Second part maps to ${after}`, [[secondStart, secondStart + 35, colors[after], 'Part 2']]);
      }
    }
    explain(frame === 2
      ? 'Each row pair shows two mates from one fragment. Neither mate reads the join in this drawing.'
      : 'The two reference matches for each join belong to one read. In IGV, look for a primary and a supplementary alignment.');
  }

  function renderTranslocationTracks() {
    if (frame === 4) {
      renderTranslocationCopyExamples();
      return;
    }
    const marker = [left, left, 'junction'];
    const a = [0, left, 'a', 'A'];
    const b = [left, length, 'b', 'B'];
    const c = [0, left, 'c', 'C'];
    const d = [left, length, 'd', 'D'];
    track('Reference chr1', [a, b, marker]);
    track('Reference chr2', [c, d, marker]);
    if (frame === 0) {
      lessonHeading('Balanced · No net gain or loss of DNA');
      explain('Segments have new neighbors, but each segment keeps the same number of copies in the sample. In our reciprocal example, A–B and C–D become A–D and C–B.');
      lessonHeading('Unbalanced · DNA is gained or lost');
      explain('At least one segment has a different copy number. A sample can gain DNA, lose DNA, or do both. In our example, A–B and C–D become A–D and C–D. B loses one copy and D gains one.');
      return;
    }
    if (frame === 5) {
      lessonHeading('Coverage on the reference · Same depth scale');
      for (const [label, changed, depth, bar] of [
        ['Balanced · chr1', 'B', 30, 'depth-half'],
        ['Balanced · chr2', 'D', 30, 'depth-half'],
        ['Unbalanced · chr1', 'B', 15, 'depth-quarter'],
        ['Unbalanced · chr2', 'D', 45, 'depth-three-quarters'],
      ]) {
        track(`${label} · ${changed} at ${depth}×`, [
          [0, left, 'depth-bar depth-half', '30×'],
          [left, length, `depth-bar ${bar}`, `${depth}×`], marker,
        ]);
      }
      explain('An ideal diploid example: two copies give 30×, one gives 15×, and three give 45×. Real depth varies. A split read or cross-chromosome pair supports a join. Depth helps tell whether segments were gained or lost.');
      check('Both samples have the A–D join. Which one gained or lost DNA?', 'The unbalanced sample. It has one B copy and three D copies instead of two of each.');
      realIgvExample('translocations', 'Use split screen to inspect a cross-chromosome connection. The Illumina figure illustrates join evidence. One connection alone does not establish whether the event is balanced.');
      return;
    }
    track('Sample chromosome 1 · New join A–D', [a, d, marker]);
    track('Sample chromosome 2 · New join C–B', [c, b, marker]);
    if (frame === 1) {
      track('Other chr1 copy · Unchanged', [a, b]);
      track('Other chr2 copy · Unchanged', [c, d]);
      explain('Count all four chromosomes. A, B, C and D still have two copies each. The two new joins show a reciprocal swap, and the unchanged counts make it balanced.');
      return;
    }
    if (frame === 2) {
      lessonHeading('One read · Two reference locations');
      const [start, end] = example.join_read;
      track('In the sample · One continuous read across A–D', [[start, end, 'read', 'read-01'], marker]);
      track('On reference chr1 · A maps here', [
        [start, left, 'a', 'A'], [left, end, 'soft-clip', `${end - left}S`], marker,
      ]);
      track('On reference chr2 · D maps here', [
        [start, left, 'soft-clip', `${left - start}S`], [left, end, 'd', 'D'], marker,
      ]);
      explain('Both rows show the same read. The striped bases are not aligned in that row. The other part can appear as a supplementary alignment on the other chromosome. The two positions shown here support one join, A–D.');
      check('Can this read tell if the event is balanced?', 'No. It shows A–D only. The two scenarios share this join. Check the other chromosome and the copy numbers.');
      return;
    }
    lessonHeading('Two reads · One DNA fragment');
    const [r1, r2] = example.join_pair;
    track('Before sequencing · One fragment crosses A–D', [
      [r1[0], left, 'a', 'A'], [left, r2[1], 'd', 'D'], marker,
    ]);
    track('In the sample · The join sits between the mates', [
      [...r1, 'a', 'R1 →'], [r1[1], r2[0], 'pair-link'], [...r2, 'd', '← R2'], marker,
    ]);
    track('On reference chr1 · R1 maps to A', [[...r1, 'a', 'R1 →']]);
    track('On reference chr2 · R2 maps to D', [[...r2, 'd', '← R2']]);
    explain('Neither read reached the join, so neither needs a soft clip in this example. R1 and R2 are still mates. In IGV, open the mate region in split screen to see the two reference locations.');
    lessonHeading('Another pair · R1 reads across the join');
    const halfRead = (r1[1] - r1[0]) / 2;
    const start = left - halfRead;
    const end = left + halfRead;
    track('In the sample · The join falls inside R1', [
      [start, left, 'a', 'R1 →'], [left, end, 'd', 'D'],
      [end, r2[0], 'pair-link'], [...r2, 'd', '← R2'], marker,
    ]);
    track(`On reference chr1 · R1 main alignment · ${halfRead}M${halfRead}S`, [
      [start, left, 'a', 'A'], [left, end, 'soft-clip', `${halfRead}S`], marker,
    ]);
    track(`On reference chr2 · R1 supplementary alignment · ${halfRead}S${halfRead}M`, [
      [start, left, 'soft-clip', `${halfRead}S`], [left, end, 'd', 'D'], marker,
    ]);
    track('On reference chr2 · R2 maps entirely to D', [[...r2, 'd', '← R2']]);
    explain('The chr1 and chr2 split alignments belong to the same R1. The orange stripes mark bases left out of each alignment. R2 is a separate read from the same fragment and does not cross the join.');
  }

  function renderTranslocationCopyExamples() {
    const colors = { A: 'a', B: 'b', C: 'c', D: 'd', E: 'read' };
    const window = [0, 150];
    function chromosome(label, segments) {
      let start = 0;
      const blocks = segments.map((segment) => {
        const end = start + (segment === 'Short D' ? 25 : 45);
        const block = [start, end, colors[segment === 'Short D' ? 'D' : segment], segment];
        start = end;
        return block;
      });
      track(label, blocks, window);
    }

    lessonHeading('Start with the same two chromosomes');
    chromosome('Before · chr1', ['A', 'B', 'C']);
    chromosome('Before · chr2', ['D', 'E']);
    explain('The other copies of chr1 and chr2 stay unchanged in all three examples. Count gains and losses across both rows.');

    lessonHeading('Move B · Balanced');
    chromosome('After · chr1', ['A', 'C']);
    chromosome('After · chr2', ['D', 'B', 'E']);
    explain('B is gone from chr1. The same B is now on chr2. The total number of B copies stays the same.');

    lessonHeading('Copy B · Unbalanced, gain only');
    chromosome('After · chr1', ['A', 'B', 'C']);
    chromosome('After · chr2', ['D', 'B', 'E']);
    explain('The original B stays on chr1. The new B on chr2 adds a copy.');

    lessonHeading('Move B and lose part of D · Unbalanced, loss only');
    chromosome('After · chr1', ['A', 'C']);
    chromosome('After · chr2', ['Short D', 'B', 'E']);
    explain('B still has the same copy number. The missing part of D is gone from these chromosomes, so the sample has one fewer copy of that part.');
    check('Does B disappearing from chr1 prove a loss?', 'No. In both move examples, B is still present on chr2. Only the last example loses DNA, and the loss is part of D.');
  }

  function renderInsertionTracks() {
    const site = [left, left, 'junction'];
    const joins = [site, [right, right, 'junction']];
    const closeUp = (position) => [position - 45, position + 45];
    const referenceWindow = closeUp(left);

    if (frame === 4) {
      renderMatchingFlanks();
      return;
    }
    if (frame === 5) {
      track('Sample · A, the insert X, and C', [
        [0, left, 'a', 'A'], [left, right, 'b', `X · ${size} bp`],
        [right, sampleLength, 'c', 'C'], ...joins,
      ]);
      track('Reference · A and C meet at one insertion site', [
        [0, left, 'a', 'A'], [left, length, 'c', 'C'], site,
      ]);
      lessonHeading('Simple insertion · Depth around A and C');
      track('Ideal depth · Same scale across A and C', [
        [0, left, 'depth-bar', '30×'], [left, length, 'depth-bar', '30×'], site,
      ]);
      explain('Depth counts aligned bases at each reference position. Bases in X may appear as an insertion or as soft clips, but they do not add depth to neighboring reference bases. There is no 0× segment for X because the reference has no X interval here.');
      lessonHeading('Insertion with matching flanks · Depth can rise over H');
      explain('In the A–H–X–H–C example, H has a reference position. Reads from both sample copies can cover the same H on the reference. Look for a possible local rise between the two clip edges. X still has no reference interval at this site.');
      lessonHeading('What to look for in real IGV data');
      explain('Depth can dip or fluctuate near the insertion if reads are clipped or hard to map. It can also stay about the same. A change in depth alone is not enough to call an insertion.');
      explain('Look below the coverage track. Several reads with soft clips at the same site can point to the insertion. A read that spans the insert may show a purple I or an insertion length. Inspect that marker to see the inserted bases.');
      const examples = [
        ['Open Illumina’s IGV screenshot of clustered soft clips',
          'https://400428970-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/spaces%2FS6tWlZO1JqcbWYgnhR2X%2Fuploads%2Fgit-blob-1429f93d18a25528a866ee061fc389c598731ba0%2Fsv_ig.ins_soft_clipped.png?alt=media'],
        ['Open the IGV guide’s purple I example',
          'https://igv.org/doc/desktop/UserGuide/tracks/alignments/viewing_alignments_basics/#indels'],
      ];
      const links = document.createElement('ul');
      for (const [label, url] of examples) {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.className = 'lesson-source';
        link.textContent = label;
        link.href = url;
        item.append(link);
        links.append(item);
      }
      byId('tracks').append(links);
      realIgvExample('insertions-with-homologies-on-the-flanks',
        'This chr5 example has a 53 bp insertion and 11 bp of matching sequence (HOMSEQ). Look for clip edges on either side of that short stretch. Reads from both sample copies can align there, so depth over the shared stretch may rise.');
      return;
    }

    function showClipControl() {
      const tracks = byId('tracks');
      tracks.classList.remove('hide-soft-clips');
      const label = document.createElement('label');
      label.className = 'clip-control';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = true;
      input.onchange = () => tracks.classList.toggle('hide-soft-clips', !input.checked);
      label.append(input, ' Show soft-clipped bases');
      tracks.append(label);
    }
    track('Reference · A and C touch', [[0, left, 'a', 'A'], [left, length, 'c', 'C'], site]);
    if (frame === 0) return;
    track(`Sample · X adds ${size} bp`, [
      [0, left, 'a', 'A'], [left, right, 'b', 'X'], [right, sampleLength, 'c', 'C'], ...joins,
    ]);
    if (frame === 1) {
      explain(`X is ${size} bp long. A 50 bp short read cannot cover all of X and reach both A and C. Different reads can reach into X from either side.`);
      return;
    }
    if (frame === 2) {
      showClipControl();
      explain('In the reference close-ups, solid blocks show aligned bases. Striped orange blocks show soft-clipped bases.');
      example.reads.slice(0, 2).forEach(({sample: [start, end], cigar}, index) => {
        const leftJoin = index === 0;
        const name = leftJoin ? 'read-01' : 'read-02';
        lessonHeading(leftJoin ? 'Left join · A to X' : 'Right join · X to C');
        track(`${name} · In the sample`, leftJoin
          ? [[start, left, 'a', 'A'], [left, end, 'b', 'X'], joins[0]]
          : [[start, right, 'b', 'X'], [right, end, 'c', 'C'], joins[1]], closeUp(leftJoin ? left : right));
        const clipLength = leftJoin ? end - left : right - start;
        track(`On the reference · Example CIGAR ${cigar}`, leftJoin
          ? [[start, left, 'a', '30 bp aligned'], [left, left + clipLength, 'soft-clip', `${clipLength}S`], site]
          : [[left - clipLength, left, 'soft-clip', `${clipLength}S`], [left, end - size, 'c', '30 bp aligned'], site], referenceWindow);
      });
      lessonHeading('In IGV · Soft clips line up at the insertion site');
      track('Reference close-up · The white line marks where A meets C', [
        [referenceWindow[0], left, 'a', 'A'],
        [left, referenceWindow[1], 'c', 'C'],
        site,
      ], referenceWindow);
      for (const clip of [20, 15, 10]) {
        const aligned = 50 - clip;
        track(`A side · ${aligned}M${clip}S`, [
          [left - aligned, left, 'a', 'Aligned'],
          [left, left + clip, 'soft-clip', `${clip}S`],
          site,
        ], referenceWindow);
      }
      for (const clip of [10, 15, 20]) {
        const aligned = 50 - clip;
        track(`C side · ${clip}S${aligned}M`, [
          [left - clip, left, 'soft-clip', `${clip}S`],
          [left, left + aligned, 'c', 'Aligned'],
          site,
        ], referenceWindow);
      }
      explain('Look at the edge where each solid block meets the stripes. Reads on both sides point to the same site, even when their clips are different lengths. The clip length only tells you how far that read reached into X.');
      lessonHeading('How to find the inserted sequence');
      explain('In IGV, turn on Show soft-clipped bases and zoom in to see the base letters. Inspect a read from each side. In this example, the right clip of 30M20S shows the start of X. The left clip of 20S30M shows the end of X.');
      const edgeLength = example.reads[0].sample[1] - left;
      const middleLength = size - 2 * edgeLength;
      const flankStart = example.reads[0].sample[0];
      const flankEnd = example.reads[1].sample[1];
      const sampleWindow = [flankStart, flankEnd];
      track('Sample view · Aligned flanks and the parts of X seen by these reads', [
        [flankStart, left, 'a', 'A: 30 bp aligned'],
        [left, left + edgeLength, 'soft-clip sequence-edge', `${edgeLength} bp`],
        [left + edgeLength, right - edgeLength, 'unread', `${middleLength} bp unseen`],
        [right - edgeLength, right, 'soft-clip sequence-edge', `${edgeLength} bp`],
        [right, flankEnd, 'c', 'C: 30 bp aligned'],
      ], sampleWindow);
      explain('The left read covers A and the first orange block. The right read covers the last orange block and C.');
      lessonHeading('How can short reads reveal the full insert?');
      lessonHeading('One read covers the whole insert · 10 bp example');
      explain('First, try a smaller insert. One 50 bp read covers 20 bp of A, all 10 bp of X, and 20 bp of C. Both flanks can anchor the same read.');
      track('In the sample · One 50 bp read', [
        [left - 20, left, 'a', '20 bp A'], [left, left + 10, 'b', '10 bp X'],
        [left + 10, left + 30, 'c', '20 bp C'],
      ], referenceWindow);
      track('On the reference · Example CIGAR 20M10I20M', [
        [left - 20, left, 'a', '20 bp A'], [left, left + 20, 'c', '20 bp C'],
        [left, left, 'insertion-mark', 'I · 10 bp'],
      ], referenceWindow);
      explain('Read the length from the alignment. Here, 10I means this read has 10 extra bases between the two matches.');
      lessonHeading(`Overlapping reads assemble the insert · ${size} bp example`);
      explain(`Back to the ${size} bp insert. One 50 bp read cannot cover it. The rows below show where four reads came from. Local assembly connects them by matching overlapping base letters, even if the internal reads do not map to the reference site.`);
      const internalStart = left + 5;
      const internalEnd = right - 5;
      const internalReadLength = example.reads[0].sample[1] - flankStart;
      const firstEnd = internalStart + internalReadLength;
      const secondStart = internalEnd - internalReadLength;
      track('Left join read · Anchored in A', [
        [flankStart, left, 'a', 'A'], [left, left + edgeLength, 'b', 'X start'],
      ], sampleWindow);
      track('Internal read 1 · Overlaps the left join read', [
        [internalStart, firstEnd, 'read', 'Internal read 1'],
      ], sampleWindow);
      track('Internal read 2 · Overlaps read 1 and the right join read', [
        [secondStart, internalEnd, 'read', 'Internal read 2'],
      ], sampleWindow);
      track('Right join read · Anchored in C', [
        [right - edgeLength, right, 'b', 'X end'], [right, flankEnd, 'c', 'C'],
      ], sampleWindow);
      track('Assembled sequence · A and C tell us where it belongs', [
        [flankStart, left, 'a', 'A'], [left, right, 'b', `X · ${size} bp`],
        [right, flankEnd, 'c', 'C'],
      ], sampleWindow);
      explain(`Read the length from the assembled sequence. If the overlaps give one clear path from A to C, count the bases between the two flanks. Here that gives ${size} bp.`);
      lessonHeading('When the full sequence stays unknown');
      explain('A gap in coverage can break the path. Repeated bases can also give more than one possible path, even with reads across the whole insert. In either case, the clips can still locate the site and show parts of X, but the full sequence or length can remain unknown.');
      check('Two reads each show a 20 bp soft clip, one at each end of X. Does that mean X is 40 bp long?', 'No. Each clip shows only the part of X that its read reached. Here the two clips leave a gap. In other cases they may overlap. The clips alone do not tell us the full length.');
      const source = document.createElement('a');
      source.href = 'https://help.dragen.illumina.com/dragen-v4.6/product-guides/dragen-v4.6/dragen-dna-pipeline/sv-calling/sv-igv-tutorial#simple-insertions';
      source.textContent = 'Open Illumina’s IGV examples';
      source.className = 'lesson-source';
      byId('tracks').append(source);
      return;
    }
    if (frame === 3) {
      const { sample: [start, end], cigar } = example.reads[2];
      track('read-03 · One continuous read in the sample', [[start, end, 'read', 'read-03'], ...joins]);
      track('Parts of the same read', [[start, left, 'a', 'A'], [left, right, 'b', 'X'], [right, end, 'c', 'C']]);
      track(`On the reference · Example CIGAR ${cigar}`, [
        [start, left, 'a', 'A'], [left, end - size, 'c', 'C'], [left, left, 'insertion-mark', `I · ${size} bp`],
      ]);
      explain(`Both flanks map. The purple I marks the insertion site. The label gives the ${size} inserted bases in this read. In IGV, you may see a purple I or a length label, depending on zoom and display settings. Click the insertion marker in IGV to inspect the inserted bases.`);
      return;
    }
  }

  function renderMatchingFlanks() {
    const hLength = 11;
    const xLength = 42;
    const hStart = left;
    const hEnd = hStart + hLength;
    const secondH = hEnd + xLength;
    const sampleC = secondH + hLength;
    const windowStart = hStart - 35;
    const referenceEnd = hEnd + 35;
    const refWindow = [windowStart, referenceEnd];
    const sampleWindow = [windowStart, sampleC + 35];
    const mark = (position) => [position, position, 'junction'];
    const show = (label, blocks, window = refWindow) => track(label, blocks, window);
    byId('tracks').classList.remove('hide-soft-clips');

    lessonHeading('Why might the sequences match?');
    explain('While copying or repairing DNA, a cell can sometimes switch to another template and copy a stretch from it. That is one way an insert can carry sequence that matches a flank. Matching bases alone do not tell us how this event formed.');
    explain('Here H stands for the same 11 bases in each purple block. The sample has an extra H and a new stretch X. Compared with the reference, it gains 53 bases in all.');
    show('Reference · A–H–C', [
      [windowStart, hStart, 'a', 'A'], [hStart, hEnd, 'homology', 'H'], [hEnd, referenceEnd, 'c', 'C'],
    ]);
    show('Sample · A–H–X–H–C', [
      [windowStart, hStart, 'a', 'A'], [hStart, hEnd, 'homology', 'H'],
      [hEnd, secondH, 'b', 'X'], [secondH, sampleC, 'homology', 'H'],
      [sampleC, sampleWindow[1], 'c', 'C'], mark(hEnd), mark(secondH),
    ], sampleWindow);

    lessonHeading('Follow one read from each side');
    const clip = 20;
    const flank = 30 - hLength;
    show('In the sample · Left read covers A, H, then the start of X', [
      [hStart - flank, hStart, 'a', 'A'], [hStart, hEnd, 'homology', 'H'],
      [hEnd, hEnd + clip, 'b', 'X'], mark(hEnd),
    ], sampleWindow);
    show('In the sample · Right read covers the end of X, H, then C', [
      [secondH - clip, secondH, 'b', 'X'], [secondH, sampleC, 'homology', 'H'],
      [sampleC, sampleC + flank, 'c', 'C'], mark(secondH),
    ], sampleWindow);
    show('On the reference · Both H copies match this one H', [
      [windowStart, hStart, 'a', 'A'], [hStart, hEnd, 'homology', 'H'],
      [hEnd, referenceEnd, 'c', 'C'], mark(hStart), mark(hEnd),
    ]);
    show('Left read · 30M20S · Clip begins after H', [
      [hStart - flank, hStart, 'a', 'A'], [hStart, hEnd, 'homology', 'H'],
      [hEnd, hEnd + clip, 'soft-clip', '20S'], mark(hEnd),
    ]);
    show('Right read · 20S30M · Clip ends before H', [
      [hStart - clip, hStart, 'soft-clip', '20S'], [hStart, hEnd, 'homology', 'H'],
      [hEnd, hEnd + flank, 'c', 'C'], mark(hStart),
    ]);
    explain('In the simple insertion, both clip edges can meet at one reference site. Here the two edges fall on either side of H. The same change can be written as adding H–X before H or X–H after H.');
    lessonHeading('Long read across both joins · What IGV can show');
    const added = hLength + xLength;
    const flankLength = hStart - windowStart;
    show('In the sample · One long read covers A–H–X–H–C', [
      [windowStart, sampleWindow[1], 'read', 'One continuous long read'],
      mark(hEnd), mark(secondH),
    ], sampleWindow);
    const referenceParts = [
      [windowStart, hStart, 'a', 'A'], [hStart, hEnd, 'homology', 'H'],
      [hEnd, referenceEnd, 'c', 'C'],
    ];
    for (const [position, cigar, label] of [
      [hStart, `${flankLength}M${added}I${flankLength + hLength}M`, 'H–X before H'],
      [hEnd, `${flankLength + hLength}M${added}I${flankLength}M`, 'X–H after H'],
    ]) {
      show(`On the reference · ${label} · ${cigar}`, [
        ...referenceParts, [position, position, 'insertion-mark', `I · ${added} bp`],
      ]);
    }
    explain('These are two possible alignments of the same read. IGV shows the insertion where the aligner placed it. The two H copies match equally well, so the marker can shift from one edge of H to the other. The inserted length is the same in both views.');
    lessonHeading('Why depth can rise over H');
    explain('Both sample copies of H can send reads to the same H in the reference. That can raise depth over this short stretch between the two clip edges. The new sequence X has no reference positions at this site, so it does not get its own depth bar.');
    explain('The rise is a clue, not a requirement. A short H or reads that are hard to map can make it hard to see.');
    check('The clip edges are 11 bp apart. Is the insert 11 bp long?',
      'No. The 11 bp between the edges is H. In this toy example the sample gained 53 bp: the 42 bp X plus one extra 11 bp H.');
  }

  function renderInversionTracks() {
    const reference = [[0, left, 'a', 'A'], [left, right, 'b', 'B →'], [right, length, 'c', 'C']];
    track('Reference · B in its original direction', reference);
    if (frame === 0) return;
    if (frame === 5) {
      lessonHeading('Short-read coverage · An ideal example');
      track('Same number of copies · Same expected depth', reference.map(([start, end]) => [
        start, end, 'depth-bar', '30×',
      ]));
      explain('The reversed sequence can still map to B. A depth change is not expected for a simple inversion. Flat depth alone cannot tell whether B is inverted.');
      realIgvExample('inversions',
        'Illumina reports a 1,455 bp inversion on chr12. The tutorial gives the variant record and a diagram of the pair directions. In IGV, group by orientation and look for pairs whose two reads both point left (LL) or both point right (RR). Check near both ends. Depth can stay flat in a simple inversion.',
        ['Open the IGV guide’s inversion screenshots', 'https://igv.org/doc/desktop/UserGuide/tracks/alignments/paired_end_alignments/#inversions']);
      return;
    }
    const marks = [left, right].map((position) => [position, position, 'junction']);
    track('Sample · B flipped, with two new joins', [
      reference[0], [left, right, 'b', '← B'], reference[2],
      ...marks,
    ]);
    if (frame === 1) return;
    if (frame === 2) {
      const center = (left + right) / 2;
      track('One read in the middle of B · In the sample', [[center - 12, center + 12, 'read', '→']]);
      track('The same read · One match on the reference', [[center - 12, center + 12, 'read', '←']]);
      check('Does this read show a new join?', 'No. It stays inside B. Reads can map in either direction even without an inversion. A pair fully inside B can also still look normal.');
      return;
    }
    if (frame === 4) {
      const start = left - 30;
      const end = right + 30;
      track('In the sample · One continuous long read', [[start, end, 'read', 'Long read'], ...marks]);
      track('Read order in the sample · 1 → 2 → 3', [
        [start, left, 'a', '1 · A'], [left, right, 'b', '2 · B'], [right, end, 'c', '3 · C'],
      ]);
      track('On the reference · Three matches from the same read', [
        [start, left, 'a', '1 →'], [left, right, 'b', '← 2'], [right, end, 'c', '3 →'],
      ]);
      explain('Parts 1 and 3 map forward. Part 2 maps in reverse. The read reaches into A and C, so it covers both new joins. A read fully contained inside B covers neither join.');
      return;
    }
    for (const [index, join] of example.joins.entries()) {
      lessonHeading(index === 0 ? 'Left join in the sample' : 'Right join in the sample');
      const marker = marks[index];
      const [s1, s2] = join.sample_pair;
      const [p1, p2] = join.reference_pair;
      const r1Color = index === 1 ? 'b' : 'read';
      const r2Color = index === 0 ? 'b' : 'read';
      track('Before sequencing · One DNA fragment crosses the join', [
        [s1[0], marker[0], index === 0 ? 'a' : 'b', index === 0 ? 'A' : '← B'],
        [marker[0], s2[1], index === 0 ? 'b' : 'c', index === 0 ? '← B' : 'C'],
        marker,
      ]);
      track(index === 0 ? 'In the sample · R1 and R2 flank the left join'
        : 'In the sample · R1 and R2 flank the right join', [
        [...s1, r1Color, 'R1 →'], [s1[1], s2[0], 'pair-link'], [...s2, r2Color, '← R2'], marker,
      ]);
      explain(index === 0
        ? 'Orange R2 comes from flipped B. When mapped to the original B, it changes from ← to →. R1 comes from A and still points →.'
        : 'Orange R1 comes from flipped B. When mapped to the original B, it changes from → to ←. R2 comes from C and still points ←.');
      track(index === 0 ? 'On the reference · Both mates point right'
        : 'On the reference · Both mates point left', [
        [...p1, r1Color, index === 0 ? 'R1 →' : '← R1'],
        [p1[1], p2[0], 'pair-link'],
        [...p2, r2Color, index === 0 ? 'R2 →' : '← R2'],
      ]);
    }
    explain('The arrows show read direction on the axis for each row. The line only links the mates. Neither read covers the join in these examples.');
  }

  function renderDuplicationTracks() {
    const [start, join] = duplication;
    const copyEnd = join + (join - start);
    const marker = [join, join, 'junction'];
    track('Reference · One copy of B', [[0, start, 'a', 'A'], [start, join, 'b', 'B'], [join, length, 'c', 'C']]);
    if (frame === 5) {
      renderDuplicationDepth(start, join);
      return;
    }
    if (frame === 0) return;
    track('Sample · Two copies side by side on one chromosome', [
      [0, start, 'a', 'A'], [start, join, 'b', 'B1'], [join, copyEnd, 'b', 'B2'],
      [copyEnd, sampleLength, 'c', 'C'], marker,
    ]);
    if (frame === 1) return;

    if (frame === 2) {
      const offset = Math.floor((join - start) / 4);
      const first = [start + offset, join - offset];
      const second = first.map((position) => position + join - start);
      lessonHeading('In the sample · Two reads from different copies');
      track('Neither read crosses the white line', [
        [...first, 'a', '02'], [...second, 'c', '03'], marker,
      ]);
      lessonHeading('On the reference · Both map inside the same B');
      track('read-02 from B1 · One continuous match', [[...first, 'a', '02']]);
      track('read-03 from B2 · One continuous match', [[...first, 'c', '03']]);
      explain('The copies have the same sequence in this example. Each read maps in one piece to B. The aligner cannot tell which sample copy it came from. The colors show the true origin in this toy example.');
      explain('A pair that stays inside one copy can also look normal. With many reads, B may have more coverage than nearby A and C because both copies send reads to the same reference region. Coverage is a clue to extra copies. A read that crosses the new join helps show that the copies sit side by side.');
      return;
    }

    function showRead(read, name, showParts = false) {
      const [fromB1, fromB2] = read.reference_blocks;
      track(`${name} · One read in the sample`, [[...read.sample, 'read', name], marker]);
      if (showParts) {
        track('Two parts of the same read', [
          [read.sample[0], join, 'a', '1'], [join, read.sample[1], 'c', '2'],
        ]);
      }
      track('Two matches on the reference · Numbers show read order', [
        [...fromB1, 'a', '1'], [...fromB2, 'c', '2'],
      ]);
      explain('Read order is 1 then 2. Reference order is 2 then 1. Both parts map in the same strand direction in this example. The change in order can appear as a split alignment.');
    }

    if (frame === 3) {
      showRead(read, 'read-01', true);
      return;
    }
    lessonHeading('Short reads · Two ends of one fragment');
    const [sampleR1, sampleR2] = pair.sample;
    const [refR1, refR2] = pair.reference;
    track('In the sample · Mates face inward', [
      [...sampleR1, 'a', 'R1 →'], [sampleR1[1], sampleR2[0], 'pair-link'], [...sampleR2, 'c', '← R2'], marker,
    ]);
    track('On the reference · The same mates face outward', [
      [...refR2, 'c', '← R2'], [refR2[1], refR1[0], 'pair-link'], [...refR1, 'a', 'R1 →'],
    ]);
    explain('R1 comes from the end of B1. R2 comes from the start of B2. With only one B in the reference, R2 lands to the left of R1. The read directions stay the same, but their order swaps.');
    lessonHeading('Long read · One read crosses the join');
    showRead(example.long_read, 'Long read');
    check('Which evidence directly covers the new join?', 'The long read in this example. A short read can also cover the join if it lands in the right place. The pair shown here gives an outward-facing clue because the join lies between its mates.');
  }

  function renderDuplicationDepth(start, end) {
    lessonHeading('Short-read coverage · An ideal diploid sample');
    explain('These rows use the same depth scale. Each chromosome usually carries one B. If one chromosome carries two copies, the sample has three copies in total.');
    for (const [label, depth, height] of [
      ['No duplication · two copies of B in total', 30, 'half'],
      ['Duplication on one chromosome · three copies of B in total', 45, 'three-quarters'],
      ['Duplication on both chromosomes · four copies of B in total', 60, 'full'],
    ]) {
      track(label, [
        [0, start, 'depth-bar depth-half', '30×'],
        [start, end, `depth-bar depth-${height} duplicated-depth`, `${depth}×`],
        [end, length, 'depth-bar depth-half', '30×'],
      ]);
    }
    explain('Reads that stay inside B1 or B2 can both pile up on B in the reference. Under even coverage and good mapping, three copies instead of two give about 1.5 times the depth.');
    lessonHeading('Evidence for the new join');
    const [refR1, refR2] = pair.reference;
    track('Short-read pair · The two mates face outward', [
      [...refR2, 'c', '← R2'], [refR2[1], refR1[0], 'pair-link'], [...refR1, 'a', 'R1 →'],
    ]);
    const [first, second] = read.reference_blocks;
    track('One read crosses the join · Read order is 1 then 2', [
      [...first, 'a', '1'], [...second, 'c', '2'],
    ]);
    check('Does higher depth prove a tandem duplication?', 'No. Higher depth suggests extra copies, but it does not tell us where they sit. Uneven sequencing and mapping can change the depth. Several outward-facing pairs or reads that cross the new join give separate clues that the copies sit side by side.');
    realIgvExample('tandem-duplication-insertions',
      'This IGV screenshot shows an 11,219 bp somatic tandem duplication in KMT2A on chr11. Compare the depth over the called region with the nearby flanks. Then look at the pair orientations for reads that face outward.');
  }

  function renderDeletionTracks() {
    track(`Reference · 0–${length} bp`, [[0, left, 'a', 'A'], [left, right, 'b', 'B'], [right, length, 'c', 'C']]);
    if (frame === 5) {
      renderDeletionDepth();
      return;
    }
    if (frame >= 1) {
      track(`Sample · 0–${sampleLength} bp`, [[0, left, 'a', 'A'], [left, sampleLength, 'c', 'C'], [left, left, 'junction']]);
    }
    if (frame === 2) {
      track(`${read.id} · Crosses the join in the sample`, [
        [...read.sample, 'read', read.id],
      ]);
      track('Parts of the same read in the sample', [
        [read.sample[0], left, 'a', 'A'],
        [left, read.sample[1], 'c', 'C'],
      ]);
      track('Matches the end of A and the start of C on the reference', [
        [...aMatch, 'a', 'A'],
        [...cMatch, 'c', 'C'],
      ]);
      track(`${read.id} · Final alignment · CIGAR ${read.cigar}`, [
        [...aMatch, 'read'],
        [aMatch[1], cMatch[0], 'gap'],
        [...cMatch, 'read'],
      ]);
      explain('The A–C join is where the last base of A touches the first base of C in the sample. One read directly covers both sides. When both sides map well, this helps locate the two edges of the deletion.');
    }
    if (frame === 4) {
      function drawPair(label, mates, showJoin = false, colors = ['a', 'c']) {
        const [first, second] = mates;
        track(`${label} · ${span(mates)} bp from end to end`, [
          [...first, colors[0], 'R1 →'],
          [first[1], second[0], 'pair-link'],
          [...second, colors[1], '← R2'],
          ...(showJoin ? [[left, left, 'junction']] : []),
        ]);
      }
      lessonHeading('Short reads · Two ends of one fragment');
      drawPair('Across the deletion · In the sample', pair.sample, true);
      drawPair('Same pair · On the reference', pair.reference);
      for (const shift of [-4, 5]) {
        drawPair('Another pair across the same region · On the reference',
          pair.reference.map(([start, end]) => [start + shift, end + shift]));
      }
      drawPair('Pair without a deletion · On the reference', pair.control_reference, false, ['read', 'read']);
      explain('The line connects R1 and R2 from the same fragment. Each read stays the same length. The pair still points inward, but its outer span on the reference is larger.');
      explain('Expected gap: about 90–110 bp from well-mapped pairs in the same library. Observed gap here: 180 bp on the reference. Several different pairs span the same region. The difference suggests roughly 70–90 bp missing, with 80 bp as a rough estimate.');
      lessonHeading('Long read · One read across the join');
      const sampleStart = pair.sample[0][0];
      const sampleEnd = pair.sample[1][1];
      const refStart = pair.reference[0][0];
      const refEnd = pair.reference[1][1];
      const longCigar = `${left - refStart}M${size}D${refEnd - right}M`;
      explain('Now imagine one continuous read of the same stretch of sample DNA. It reads through the white line, where the end of A touches the start of C.');
      track(`One continuous read · In the sample · ${sampleEnd - sampleStart} bp`, [
        [sampleStart, sampleEnd, 'read', 'Long read'], [left, left, 'junction'],
      ]);
      track(`Same long read · On the reference · Example CIGAR ${longCigar}`, [
        [refStart, left, 'read', 'Matches A'],
        [left, right, 'gap'],
        [right, refEnd, 'read', 'Matches C'],
      ]);
      explain('The short-read pair points to the region through an unusually wide span. The long read contains the join itself. If both sides map well, it can help locate both edges of the deletion. A short read can also show the join when it happens to cross it.');
      check('IGV check: Two blocks and a line. Are they two mates or one read?', `Turn off View as pairs and inspect the alignment. A mate connector disappears. A gap within one read can remain and show up as D in its CIGAR, for example ${longCigar}.`);
    }
  }

  function renderDeletionDepth() {
    lessonHeading('Short-read coverage · An ideal example');
    explain('Each row uses the same depth scale. 30× means that 30 reads cover a base. The numbers here are examples for a diploid sample with even coverage and good mapping.');
    const regions = [[0, left], [left, right], [right, length]];
    for (const [label, depths] of [
      ['No deletion · two copies of B', [30, 30, 30]],
      ['Heterozygous deletion · one copy of B', [30, 15, 30]],
      ['Homozygous deletion · zero copies of B', [30, 0, 30]],
    ]) {
      track(label, regions.map(([start, end], i) => [
        start, end, `depth-bar depth-${depths[i]}`, `${depths[i]}×`,
      ]));
    }
    lessonHeading('Where does the dip come from?');
    explain('Reads from an intact copy can still pile up inside B. The deleted copy contributes reads on either side, but none of its bases cover B. A mate connector or a CIGAR D can cross B on screen without adding aligned bases there.');
    check('Does a dip prove a deletion?', 'No. Low coverage, uneven sequencing, GC bias or reads that are hard to map can also cause a dip. A true deletion may have a weak or noisy dip. Compare the region with nearby DNA and look for several unusual pairs or reads that cross the join.');
    realIgvExample('deletions',
      'The first IGV screenshot shows a 10,305 bp heterozygous deletion on chr17. Look for lower coverage inside the called region and pairs with a wider-than-usual span. These pairs appear red with the tutorial’s insert-size coloring.');
  }

  byId('previous').onclick = () => { stop(); render(frame - 1); };
  byId('next').onclick = () => { stop(); render(frame + 1); };
  byId('play').onclick = () => {
    if (timer !== null) { stop(); return; }
    if (frame === steps.length - 1) render(0);
    byId('play').textContent = 'Pause';
    timer = setInterval(() => {
      render(frame + 1);
      if (frame === steps.length - 1) stop();
    }, 2600);
  };
  byId('controls').hidden = false;
  render(0);
}

const caseTitles = new Map([['deletion', 'Deletion'], ['duplication', 'Tandem duplication'], ['inversion', 'Inversion'], ['insertion', 'Insertion'], ['translocation', 'Balanced translocation']]);
const pageParams = new URLSearchParams(location.search);
const requestedCase = pageParams.get('case');
const caseName = caseTitles.has(requestedCase) ? requestedCase : 'deletion';
const translocationType = pageParams.get('type') === 'unbalanced' ? 'unbalanced' : 'balanced';
const requestedPattern = pageParams.get('pattern');
const unbalancedPattern = ['gain', 'loss'].includes(requestedPattern) ? requestedPattern : 'gain-loss';
const caseTitle = caseName === 'translocation' && translocationType === 'unbalanced'
  ? 'Unbalanced translocation' : caseTitles.get(caseName);
if (caseName === 'translocation') {
  byId('translocation-types').hidden = false;
  byId(`${translocationType}-type`).setAttribute('aria-current', 'page');
  if (translocationType === 'unbalanced') {
    byId('unbalanced-types').hidden = false;
    byId(`${unbalancedPattern}-kind`).setAttribute('aria-current', 'page');
  }
}
byId('case-title').textContent = caseTitle;
byId(`${caseName}-case`).setAttribute('aria-current', 'page');
document.title = `SV Storyboard · ${caseTitle}`;

fetch(`./cases/${caseName}.json`)
  .then((response) => {
    if (!response.ok) throw new Error(response.status);
    return response.json();
  })
  .then(setup)
  .catch(() => {
    byId('title').textContent = 'Could not load the example';
    byId('description').textContent = 'Run python3 app.py and open the local address shown in the terminal.';
  });
