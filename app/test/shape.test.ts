import type { PlanAnswer, RideDetails } from '../src/core/answers';
import { courseRides } from '../src/guide/course';
import type { Position } from '../src/map/shape';
import { boundsOf, partOf, shapeOf } from '../src/map/shape';
import type { OptionsAnswer } from '../src/trip/journeys';
import { contract } from './contracts';

const L: Position[] = [
  [0, 0],
  [2, 0],
  [2, 2],
];

it('draws a path little by little', () => {
  expect(partOf([L], 0)).toEqual([]);
  expect(partOf([L], 0.25)).toEqual([
    [
      [0, 0],
      [1, 0],
    ],
  ]);
  expect(partOf([L], 0.75)[0]).toEqual([
    [0, 0],
    [2, 0],
    [2, 1],
  ]);
  expect(partOf([L], 1)).toEqual([L]);
});

it('finishes a path before starting the next', () => {
  const next: Position[] = [
    [5, 0],
    [9, 0],
  ];
  expect(partOf([L, next], 0.5)).toEqual([L]);
  expect(partOf([L, next], 0.75)[1]).toEqual([
    [5, 0],
    [7, 0],
  ]);
});

it('joins the ride with its path', () => {
  const { answer } = contract<PlanAnswer>('plan');
  const ride = contract<RideDetails>('ride').answer;
  const option = (answer as OptionsAnswer).journeys[0][0];
  const from = { name: 'a', lat: -19.9, lon: -43.9 };
  const to = { name: 'b', lat: -19.9, lon: -43.88 };

  const shape = shapeOf(from, courseRides(option, [ride]), to);

  expect(shape.tubes).toEqual([ride.path]);
  expect(shape.stops).toHaveLength(2);
  expect(shape.joints).toHaveLength(2);
  expect(boundsOf(shape.tubes.flat())).toEqual([-43.9, -19.9, -43.88, -19.9]);
});
